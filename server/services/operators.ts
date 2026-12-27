import { and, asc, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { parseChannelUrl } from '../../domain/youtube-url.ts';
import type { Db } from '../db/client.ts';
import { withRetry } from '../db/retry.ts';
import { channels, closurePauses, operatorActions } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { lookupChannel } from '../youtube/client.ts';
import { applyCheckResult, MISSES_TO_CLOSE } from './check-result.ts';
import { close, hide, lockClosures, lockSky, reopen, type Sky } from './sky-state.ts';

// 運営者による操作（F-5、仕様書 7.2）

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const REASON_MAX = 500;
const LIST_LIMIT = 50;

export const OPERATOR_ACTIONS = ['hide', 'reopen', 'close'] as const;
export type OperatorAction = (typeof OPERATOR_ACTIONS)[number];

/** いまの状態で行える操作。画面の表示と、実行時の確認の両方に使う */
export function availableActions({ status, hiddenBy }: Pick<Sky, 'status' | 'hiddenBy'>): OperatorAction[] {
  if (status === 'open') return ['hide'];
  // 本人が止めた夜空も、運営者の非公開に切り替えられる。本人の申請では再公開できなくなる
  if (status === 'hidden') return hiddenBy === 'operator' ? ['reopen'] : ['hide', 'reopen'];
  // 切り離した夜空は本人確認ができず元に戻せないため、止めるなら閉じる
  return status === 'detached' ? ['close'] : [];
}

function requireReason(input: string): string {
  const reason = input.trim();
  if (reason === '' || [...reason].length > REASON_MAX) throw new AppError('INVALID_REASON');
  return reason;
}

/**
 * 夜空を探す。URLは必ずAPIで照合する。保存済みのhandleは別人に移っていることがあり、
 * そのまま使うと違う夜空を止めてしまうため。API障害のときは、UUIDか固定URLで探す。
 */
export async function findSkyId(db: Db, input: string): Promise<string | null> {
  const text = input.trim();
  const id = text.split(/[/?#]/).find((part) => UUID.test(part));
  if (id) {
    const [sky] = await db.select({ id: channels.id }).from(channels).where(eq(channels.id, id));
    return sky?.id ?? null;
  }
  const target = parseChannelUrl(text);
  if (!target) throw new AppError('INVALID_URL');
  const result = await lookupChannel(db, 'operator', target);
  const youtubeId = result.status === 'found' ? result.youtubeId : target.by === 'id' ? target.value : null;
  const sky = youtubeId ? await withRetry(db, (tx) => applyCheckResult(tx, youtubeId, result)) : undefined;
  if (sky) return sky.id;
  if (result.status === 'unavailable') throw new AppError('YOUTUBE_UNAVAILABLE');
  return null;
}

/** 機数は返さない（機能定義 4.6） */
const view = {
  id: channels.id,
  youtubeChannelId: channels.youtubeChannelId,
  status: channels.status,
  hiddenBy: channels.hiddenBy,
  missingCount: channels.missingCount,
  refreshedAt: channels.refreshedAt,
};

export async function getSkyForOperator(db: Db, id: string) {
  const [sky] = await db.select(view).from(channels).where(eq(channels.id, id));
  if (!sky) return null;
  const history = await db
    .select({
      id: operatorActions.id,
      action: operatorActions.action,
      reason: operatorActions.reason,
      createdAt: operatorActions.createdAt,
    })
    .from(operatorActions)
    .where(eq(operatorActions.channelId, id))
    .orderBy(desc(operatorActions.createdAt))
    .limit(LIST_LIMIT);
  return { ...sky, actions: availableActions(sky), history };
}

export async function operate(
  db: Db,
  operatorId: string,
  input: { skyId: string; action: OperatorAction; reason: string },
): Promise<void> {
  const reason = requireReason(input.reason);
  await withRetry(db, async (tx) => {
    if (input.action === 'close') await lockClosures(tx);
    const sky = await lockSky(tx, input.skyId);
    if (!sky) throw new AppError('NOT_FOUND');
    if (!availableActions(sky).includes(input.action)) throw new AppError('SKY_STATE_CONFLICT');
    if (input.action === 'hide') await hide(tx, sky, 'operator');
    else if (input.action === 'reopen') await reopen(tx, sky);
    else await close(tx, sky, 'operator');
    await tx.insert(operatorActions).values({ operatorId, channelId: sky.id, action: input.action, reason });
  });
}

/** 停止中なら、停止した日時と、再開すると閉じる候補を返す */
export async function getClosurePause(db: Db) {
  const [pause] = await db
    .select({ pausedAt: closurePauses.pausedAt })
    .from(closurePauses)
    .where(isNull(closurePauses.resumedAt));
  if (!pause) return null;
  const candidates = await db
    .select(view)
    .from(channels)
    .where(closureCandidates)
    .orderBy(asc(channels.refreshedAt))
    .limit(LIST_LIMIT);
  return { ...pause, candidates, total: await db.$count(channels, closureCandidates) };
}

const closureCandidates = and(
  inArray(channels.status, ['open', 'hidden']),
  gte(channels.missingCount, MISSES_TO_CLOSE),
);

/** 閉鎖を再開し、候補をすぐに確認し直す。再確認でも見つからない夜空だけが閉じる */
export async function resumeClosures(db: Db, operatorId: string, input: string): Promise<void> {
  const reason = requireReason(input);
  await withRetry(db, async (tx) => {
    await lockClosures(tx);
    const { rowCount } = await tx
      .update(closurePauses)
      .set({ resumedAt: sql`now()`, resumedBy: operatorId, reason })
      .where(isNull(closurePauses.resumedAt));
    if (rowCount !== 1) throw new AppError('SKY_STATE_CONFLICT');
    await tx.update(channels).set({ nextCheckAt: sql`now()` }).where(closureCandidates);
  });
}
