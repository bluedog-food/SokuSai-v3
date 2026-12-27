import { data } from 'react-router';
import { AppError, type ErrorCode } from '../server/errors.ts';

export type ActionFailure = { error: ErrorCode; registrationId?: string };

/** 利用者に伝える失敗は画面へ返し、想定外の例外はそのまま投げる */
export function failure(error: unknown) {
  if (!(error instanceof AppError)) throw error;
  const headers: HeadersInit = error.retryAfterSeconds ? { 'Retry-After': String(error.retryAfterSeconds) } : {};
  return data<ActionFailure>({ error: error.code, registrationId: error.registrationId }, { status: error.status, headers });
}

/** loaderで見つからなかったときに404の画面を出す */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_FOUND') throw data(null, { status: 404 });
    throw error;
  }
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const isUuid = (value: string) => UUID.test(value);

export function uuidParam(value: string): string {
  if (!isUuid(value)) throw data(null, { status: 404 });
  return value;
}

export async function formText(request: Request) {
  const form = await request.formData();
  return (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };
}
