import { auth } from '../server/auth.ts';
import { AppError, type ErrorCode } from '../server/errors.ts';
import { MESSAGES } from './messages.ts';

const headers = { 'Cache-Control': 'private, no-store' };

/** 失敗の形式を { error: { code, message } } に揃える（仕様書 4.6） */
export function apiError(cause: ErrorCode | AppError) {
  const { code, status, retryAfterSeconds } = typeof cause === 'string' ? new AppError(cause) : cause;
  const { title, detail } = MESSAGES[code];
  return Response.json(
    { error: { code, message: `${title}。${detail}` } },
    { status, headers: { ...headers, ...(retryAfterSeconds && { 'Retry-After': String(retryAfterSeconds) }) } },
  );
}

/** ログインが必要なAPIの共通処理（仕様書 4） */
export async function api(request: Request, run: (userId: string) => Promise<{ status?: number; body: unknown }>) {
  try {
    const session = await auth().api.getSession({ headers: request.headers });
    if (!session) throw new AppError('UNAUTHENTICATED');
    const { status, body } = await run(session.user.id);
    return Response.json(body, { status, headers });
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return apiError(error);
  }
}
