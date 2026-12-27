import type { Db, Tx } from './client.ts';

/** デッドロック、一意制約、（削除と重なった）外部キー制約 */
const RETRYABLE = new Set(['40P01', '23505', '23503']);
const ATTEMPTS = 4;

export function sqlState(error: unknown): string | undefined {
  for (let e = error; e instanceof Error; e = e.cause) {
    if ('code' in e && typeof e.code === 'string') return e.code;
  }
  return undefined;
}

/** 競合したらトランザクション全体を3回までやり直す（仕様書 6.2） */
export async function withRetry<T>(db: Db, run: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(run);
    } catch (error) {
      if (attempt >= ATTEMPTS || !RETRYABLE.has(sqlState(error) ?? '')) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 20 * attempt));
    }
  }
}
