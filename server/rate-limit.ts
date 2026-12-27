import { RateLimiterPostgres, RateLimiterRes } from 'rate-limiter-flexible';
import { pool } from './db/client.ts';
import { AppError } from './errors.ts';

/** 回数制限（F-4、仕様書 8） */
const RULES = {
  register: { points: 20, duration: 60 * 60 },
  registerDay: { points: 50, duration: 24 * 60 * 60 },
  loginStart: { points: 20, duration: 60 },
  fly: { points: 30, duration: 60 },
  searchMinute: { points: 10, duration: 60 },
  searchDay: { points: 100, duration: 24 * 60 * 60 },
  requestCreate: { points: 10, duration: 24 * 60 * 60 },
  // 申請の期限（72時間）より長く数え、期限内に回数が戻らないようにする
  verifyMinute: { points: 1, duration: 60 },
  verifyTotal: { points: 30, duration: 73 * 60 * 60 },
  // 申請を何件作っても、1つの接続元が使える枠を限る
  verifyDay: { points: 20, duration: 24 * 60 * 60 },
} as const;

type Rule = keyof typeof RULES;
const limiters = new Map<Rule, RateLimiterPostgres>();

function limiter(rule: Rule) {
  let found = limiters.get(rule);
  if (!found) {
    found = new RateLimiterPostgres({
      storeClient: pool(),
      storeType: 'pool',
      tableName: 'rate_limits',
      tableCreated: true,
      keyPrefix: rule,
      ...RULES[rule],
    });
    limiters.set(rule, found);
  }
  return found;
}

export async function consume(rule: Rule, key: string) {
  try {
    await limiter(rule).consume(key);
  } catch (error) {
    if (!(error instanceof RateLimiterRes)) throw error;
    throw new AppError('RATE_LIMITED', { retryAfterSeconds: Math.ceil(error.msBeforeNext / 1000) });
  }
}

/** 退会時に、利用者IDを含む記録を消す */
export async function forgetLimits(key: string) {
  for (const rule of Object.keys(RULES) as Rule[]) await limiter(rule).delete(key);
}
