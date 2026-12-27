const STATUS = {
  INVALID_URL: 400,
  INVALID_NICKNAME: 400,
  UNAUTHENTICATED: 401,
  NOT_FOUND: 404,
  CHANNEL_NOT_FOUND: 404,
  ALREADY_REGISTERED: 409,
  SKY_UNAVAILABLE: 409,
  REGISTRATION_LIMIT: 409,
  ALREADY_FLOWN: 409,
  REQUEST_ID_CONFLICT: 409,
  INVALID_REQUEST: 400,
  INVALID_ANNIVERSARY: 400,
  ANNIVERSARY_DUPLICATE: 409,
  ANNIVERSARY_LIMIT: 409,
  ANNIVERSARY_LOCKED: 409,
  RATE_LIMITED: 429,
  YOUTUBE_UNAVAILABLE: 503,
  CODE_NOT_FOUND: 409,
  REQUEST_EXPIRED: 409,
  SKY_NOT_HIDDEN: 409,
  HIDDEN_BY_OPERATOR: 409,
  INVALID_REASON: 400,
  SKY_STATE_CONFLICT: 409,
} as const;

export type ErrorCode = keyof typeof STATUS;

/** 利用者に理由を伝える失敗。想定外の例外とは区別する */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryAfterSeconds: number | undefined;
  /** 登録済みだったときの、本人の登録ID */
  readonly registrationId: string | undefined;

  constructor(code: ErrorCode, options?: { retryAfterSeconds?: number; registrationId?: string }) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS[code];
    this.retryAfterSeconds = options?.retryAfterSeconds;
    this.registrationId = options?.registrationId;
  }
}
