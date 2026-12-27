import { sql } from 'drizzle-orm';
import { fromDrizzle, PgBoss } from 'pg-boss';
import { pool, type Tx } from '../db/client.ts';
import { describeError, logger } from '../log.ts';

export const CACHE_PURGE = 'cache-purge';
export type CachePurgeData = { paths: string[] };

/**
 * 引数にhandleを含むため、12時間以内に履歴ごと消えるようにする（仕様書 5.1）。
 * 保持期限は再試行のたびに数え直されるので、最長でも
 * 6回 ×（待ち1時間 + 実行1分）+ 完了後1時間 ≒ 7時間に収まる値にしている。
 */
const CACHE_PURGE_OPTIONS = {
  retryLimit: 5,
  retryDelay: 60,
  retryBackoff: false,
  expireInSeconds: 60,
  retentionSeconds: 60 * 60,
  deleteAfterSeconds: 60 * 60,
};

/** 運営者への通知。handleやチャンネルIDは含めない */
export const OPERATOR_NOTICE = 'operator-notice';
export type Notice = { kind: 'closure-paused' } | { kind: 'deadline'; count: number } | { kind: 'quota-exhausted' };

export const CHANNEL_REFRESH = 'channel-refresh';
export const CHANNEL_EXPIRE = 'channel-expire';
export const REQUEST_CLEANUP = 'request-cleanup';
export const DEADLINE_WATCH = 'deadline-watch';

/** 定期処理は次の回にまた動くため、失敗しても1回だけやり直す */
const PERIODIC_OPTIONS = { retryLimit: 1, retryDelay: 60, expireInSeconds: 55 * 60 };

const QUEUES = {
  [CACHE_PURGE]: CACHE_PURGE_OPTIONS,
  [OPERATOR_NOTICE]: { retryLimit: 10, retryDelay: 60, retryBackoff: true, expireInSeconds: 60 },
  [CHANNEL_REFRESH]: PERIODIC_OPTIONS,
  [CHANNEL_EXPIRE]: PERIODIC_OPTIONS,
  [REQUEST_CLEANUP]: PERIODIC_OPTIONS,
  [DEADLINE_WATCH]: PERIODIC_OPTIONS,
};

/** マイグレーションの一部として、ジョブ用のテーブルとキューを用意する */
export async function installQueues(connectionString: string) {
  const boss = new PgBoss({ connectionString, supervise: false, schedule: false });
  boss.on('error', (error) => logger.error(describeError(error), 'ジョブの準備でエラーが起きました'));
  await boss.start();
  try {
    for (const [name, options] of Object.entries(QUEUES)) {
      await boss.createQueue(name, options);
      await boss.updateQueue(name, options);
    }
  } finally {
    await boss.stop({ graceful: false });
  }
}

let sender: Promise<PgBoss> | undefined;

/** 登録だけを行う。実行と保守は worker に任せる */
function getSender(): Promise<PgBoss> {
  sender ??= (async () => {
    const boss = new PgBoss({
      db: { executeSql: (text, values) => pool().query(text, values) },
      supervise: false,
      schedule: false,
      migrate: false,
    });
    boss.on('error', (error) => logger.error(describeError(error), 'ジョブの登録でエラーが起きました'));
    await boss.start();
    return boss;
  })().catch((error) => {
    sender = undefined;
    throw error;
  });
  return sender;
}

export async function stopSender() {
  await (await sender)?.stop({ graceful: false });
  sender = undefined;
}

/**
 * キャッシュの消去を「すぐ」と「60秒後」の2回登録する。2回目は、消去の直前に始まった応答が
 * 古い夜空を再びキャッシュした場合に備える。同じトランザクションで登録するため、消し漏れない。
 */
export async function enqueuePurge(tx: Tx, paths: string[]) {
  if (paths.length === 0) return;
  const boss = await getSender();
  const data: CachePurgeData = { paths };
  const db = fromDrizzle(tx, sql);
  await boss.send(CACHE_PURGE, data, { db });
  await boss.send(CACHE_PURGE, data, { db, startAfter: 60 });
}

/** 運営者への通知を、きっかけになった変更と同じトランザクションで登録する */
export async function enqueueNotice(tx: Tx, notice: Notice) {
  const boss = await getSender();
  // 枠切れは1時間ごとに起きうるため、1日1通にまとめる
  const once = notice.kind === 'quota-exhausted' ? { singletonKey: notice.kind, singletonSeconds: 24 * 60 * 60 } : {};
  await boss.send(OPERATOR_NOTICE, notice, { db: fromDrizzle(tx, sql), ...once });
}
