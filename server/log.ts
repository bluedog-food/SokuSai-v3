import { DrizzleQueryError } from 'drizzle-orm/errors';
import { pino } from 'pino';

export const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });

/**
 * チャンネルID、handle、ニックネームをログに残さない（仕様書 5.1）。
 * Drizzleの例外はSQLの引数を、PostgreSQLの detail は値を含むため、どちらも出さない。
 */
export function describeError(error: unknown): Record<string, unknown> {
  if (error instanceof DrizzleQueryError) return { query: true, ...describeError(error.cause) };
  if (!(error instanceof Error)) return { name: typeof error };
  const { code, constraint } = error as { code?: unknown; constraint?: unknown };
  return {
    name: error.name,
    code,
    constraint,
    stack: error.stack?.split('\n').filter((line) => /^\s+at /.test(line)).slice(0, 8),
  };
}

/** URLのうち、handle、クエリ（OAuthのcodeなど）を伏せる */
export function redactPath(url: string): string {
  return (url.split('?')[0] ?? '').replace(/\/(?:@|%40)[^/]*/gi, '/@*');
}
