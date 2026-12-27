import { expect, test } from 'vitest';
import { parseEnv } from '../../server/env.ts';

const base = {
  DATABASE_URL: 'postgres://x',
  APP_URL: 'https://sokusai.test',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'x',
  GOOGLE_CLIENT_SECRET: 'x',
  YOUTUBE_API_KEY: 'x',
};
const contact = { CONTACT_EMAIL: 'contact@example.com' };
const proxies = { TRUSTED_PROXIES: 'none' };
const smtp = { SMTP_URL: 'smtp://mail.test', MAIL_FROM: 'from@example.com', OPERATOR_EMAIL: 'operator@example.com' };

test('問い合わせ先と通知先は、本番でだけ必須にする', () => {
  expect(() => parseEnv(base)).not.toThrow();
  const production = { ...base, NODE_ENV: 'production' };
  expect(() => parseEnv({ ...production, ...smtp })).toThrow('CONTACT_EMAIL');
  expect(() => parseEnv({ ...production, ...contact })).toThrow('SMTP_URL');
  expect(() => parseEnv({ ...production, ...contact, ...smtp })).toThrow('TRUSTED_PROXIES');
  expect(() => parseEnv({ ...production, ...contact, ...smtp, ...proxies })).not.toThrow();
});
