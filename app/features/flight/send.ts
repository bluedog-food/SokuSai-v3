import type { ErrorCode } from '../../../server/errors.ts';

export type SendResult =
  | { status: 'flown'; isSpecial: boolean }
  | { status: 'failed'; code: ErrorCode }
  /** 記録されたかどうか分からない。同じ requestId で再送する */
  | { status: 'unknown' };

const TIMEOUT_MS = 15_000;

export async function sendPlane(registrationId: string, requestId: string): Promise<SendResult> {
  try {
    const response = await fetch(`/api/registrations/${registrationId}/planes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.json();
    if (response.ok) return { status: 'flown', isSpecial: body.isSpecial === true };
    if (response.status < 500 && body.error?.code) return { status: 'failed', code: body.error.code };
  } catch {
    // 下で「分からない」として扱う
  }
  return { status: 'unknown' };
}
