import { createTransport } from 'nodemailer';
import { env } from './env.ts';
import type { Notice } from './jobs/queue.ts';
import { logger } from './log.ts';

const TIMEOUT_MS = 20_000;

function compose(notice: Notice): { subject: string; text: string } {
  const admin = `${env().APP_URL}/admin/channels`;
  switch (notice.kind) {
    case 'closure-paused':
      return {
        subject: '夜空の閉鎖を停止しました',
        text: `「見つからない」による閉鎖が1日の上限に達したため、停止しました。YouTube側の異常でないかを確かめ、問題がなければ再開してください。\n停止中も、最終更新から29日の期限による切り離しと閉鎖は続きます。\n\n${admin}`,
      };
    case 'deadline':
      return {
        subject: `期限が近い夜空が${notice.count}件あります`,
        text: `最終更新から20日を過ぎた夜空が${notice.count}件あります。29日に達すると、公開中の夜空は切り離し、非公開の夜空は閉じます。どちらも元に戻せません。\nYouTube APIのキー、1日の上限、workerの状態を確かめてください。`,
      };
    case 'quota-exhausted':
      return {
        subject: 'YouTube APIの定期更新の枠を使い切りました',
        text: '残りの夜空は、枠が戻ってから更新します。続くようなら、増枠の申請と枠の配分の見直しが必要です。',
      };
  }
}

/** 運営者へ知らせる。失敗したら例外を投げ、ジョブの再試行に任せる */
export async function notifyOperator(notice: Notice): Promise<void> {
  const { SMTP_URL, MAIL_FROM, OPERATOR_EMAIL } = env();
  const { subject, text } = compose(notice);
  if (!SMTP_URL) {
    logger.error({ notice }, `運営者への通知（SMTPが未設定）: ${subject}`);
    return;
  }
  const transport = createTransport({
    url: SMTP_URL,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  try {
    await transport.sendMail({ from: MAIL_FROM, to: OPERATOR_EMAIL, subject: `[SokuSai] ${subject}`, text });
  } finally {
    transport.close();
  }
}
