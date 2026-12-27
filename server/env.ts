import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.string().optional(),
  DATABASE_URL: z.string().min(1),
  /** 公開するURLのオリジン。例: https://sokusai.app */
  APP_URL: z.url().transform((url) => new URL(url).origin),
  BETTER_AUTH_SECRET: z.string().min(32),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  YOUTUBE_API_KEY: z.string().min(1),
  /** 信頼するプロキシ（CDNやCaddy）のIP範囲。カンマ区切りで、loopback などの別名も使える。
   * 本番では必須。プロキシを置かないなら none と書く */
  TRUSTED_PROXIES: z.string().optional(),
  /** CDNのキャッシュを消すAPI。CDNを置かないなら、両方とも指定しない */
  CDN_PURGE_ENDPOINT: z.url().optional(),
  CDN_PURGE_TOKEN: z.string().min(1).optional(),
  /** 運営者への通知（F-3）。本番では必須。開発では、指定しなければログにだけ残る */
  SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
  MAIL_FROM: z.string().min(1).optional(),
  OPERATOR_EMAIL: z.email().optional(),
  /** 本人・事務所向けの問い合わせ先。画面に表示される。本番では必須 */
  CONTACT_EMAIL: z.email().optional(),
  /** テスト用の偽サーバーに向けるときだけ指定する */
  YOUTUBE_API_ROOT: z.url().optional(),
}).refine((e) => !e.CDN_PURGE_ENDPOINT === !e.CDN_PURGE_TOKEN, { path: ['CDN_PURGE_TOKEN'] })
  .refine((e) => !e.SMTP_URL || (e.MAIL_FROM && e.OPERATOR_EMAIL), { path: ['MAIL_FROM', 'OPERATOR_EMAIL'] })
  // 本番で漏れると、本人からの連絡（E-3）も、期限切れの通知（F-3）も届かない
  .refine((e) => e.NODE_ENV !== 'production' || e.CONTACT_EMAIL, { path: ['CONTACT_EMAIL'] })
  .refine((e) => e.NODE_ENV !== 'production' || e.SMTP_URL, { path: ['SMTP_URL'] })
  // 漏れると、全員が同じ接続元として回数制限を受ける
  .refine((e) => e.NODE_ENV !== 'production' || e.TRUSTED_PROXIES?.trim(), { path: ['TRUSTED_PROXIES'] });

/** Express の trust proxy に渡す値。未設定か none なら、どのプロキシも信じない */
export function trustedProxies(value: string | undefined): string[] | false {
  const ranges = (value ?? '').split(',').map((range) => range.trim()).filter(Boolean);
  return ranges.length === 0 || ranges[0] === 'none' ? false : ranges;
}

let cached: z.infer<typeof schema> | undefined;

/** 値は表示せず、足りない変数名だけを伝える */
export function parseEnv(source: Record<string, string | undefined>) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => issue.path.join(', ')))];
    throw new Error(`環境変数が未設定か、形式が正しくありません: ${names.join(', ')}（.env.example を参照）`);
  }
  return parsed.data;
}

export function env() {
  cached ??= parseEnv(process.env);
  return cached;
}
