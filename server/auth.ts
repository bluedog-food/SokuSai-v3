import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { eq } from 'drizzle-orm';
import { redirect } from 'react-router';
import { type Db, db } from './db/client.ts';
import * as schema from './db/schema.ts';
import { env } from './env.ts';
import { AppError } from './errors.ts';
import { describeError, logger } from './log.ts';
import { forgetLimits } from './rate-limit.ts';

const FRESH_LOGIN_MS = 60 * 60 * 1000;

/** ログイン後に使わないトークンは保存しない（仕様書 5.1） */
const withoutTokens = async <T extends object>(account: T) => ({
  data: {
    ...account,
    accessToken: null,
    refreshToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    refreshTokenExpiresAt: null,
  },
});

export function createAuth(database: Db) {
  const { APP_URL, BETTER_AUTH_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = env();
  return betterAuth({
    baseURL: APP_URL,
    secret: BETTER_AUTH_SECRET,
    trustedOrigins: [APP_URL],
    database: drizzleAdapter(database, { provider: 'pg', schema, usePlural: true }),
    socialProviders: {
      google: {
        clientId: GOOGLE_CLIENT_ID,
        clientSecret: GOOGLE_CLIENT_SECRET,
        prompt: 'select_account',
        // 名前と画像は使わないため保存しない
        mapProfileToUser: () => ({ name: '', image: undefined }),
      },
    },
    // 同じメールアドレスでも、別のGoogleアカウントは別人かもしれないため、自動では連携しない
    account: { updateAccountOnSignIn: false, accountLinking: { disableImplicitLinking: true } },
    databaseHooks: {
      account: { create: { before: withoutTokens }, update: { before: withoutTokens } },
      session: { create: { before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }) } },
    },
    advanced: { database: { generateId: 'uuid' }, ipAddress: { disableIpTracking: true } },
    onAPIError: { errorURL: `${APP_URL}/login` },
    telemetry: { enabled: false },
    logger: {
      // 利用者の情報が混ざりうる引数は出さない
      log: (level, message) => logger[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'debug']({ from: 'better-auth' }, message),
    },
  });
}

let cached: ReturnType<typeof createAuth> | undefined;
export function auth() {
  cached ??= createAuth(db());
  return cached;
}

/** ログインしていなければ、ログイン画面へ移す。ログイン後は元の画面へ戻る */
export async function requireUser({ request, url }: { request: Request; url: URL }) {
  const session = await auth().api.getSession({ headers: request.headers });
  if (session) return { id: session.user.id, loggedInAt: session.session.createdAt };
  // request.url は、画面内の遷移では末尾に .data が付く。正規化済みの url を使う
  const back = request.method === 'GET' ? `?next=${encodeURIComponent(url.pathname + url.search)}` : '';
  throw redirect(`/login${back}`, { headers: { 'Cache-Control': 'private, no-store' } });
}

/** 運営者でなければ、画面があること自体を伝えない */
export async function requireOperator(args: { request: Request; url: URL }) {
  const user = await requireUser(args);
  const [row] = await db()
    .select({ isOperator: schema.users.isOperator })
    .from(schema.users)
    .where(eq(schema.users.id, user.id));
  if (!row?.isOperator) throw new Response(null, { status: 404 });
  return user;
}

/** 別のサイトから送られた変更の要求を拒否する（仕様書 8） */
export function requireSameOrigin(request: Request) {
  if (request.headers.get('Origin') !== env().APP_URL) throw new Response(null, { status: 403 });
}

export const isFreshLogin = (loggedInAt: Date) => Date.now() - loggedInAt.getTime() < FRESH_LOGIN_MS;

/** 退会（A-2、仕様書 6.9）。登録や記念日は連動して消え、星は匿名で残る */
export async function deleteAccount(database: Db, userId: string) {
  const { rowCount } = await database.delete(schema.users).where(eq(schema.users.id, userId));
  if (rowCount !== 1) throw new AppError('NOT_FOUND');
  try {
    await forgetLimits(userId);
  } catch (error) {
    // 退会は完了している。残った記録も1時間ほどで消える
    logger.warn(describeError(error), '回数制限の記録を消せませんでした');
  }
}
