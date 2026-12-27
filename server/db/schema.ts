import { sql } from 'drizzle-orm';
import {
  bigint, boolean, check, date, doublePrecision, index, integer, pgTable, primaryKey,
  smallint, text, timestamp, unique, uniqueIndex, uuid, varchar,
} from 'drizzle-orm/pg-core';

// 仕様書 5 のデータモデル。列の意味と制約の理由は仕様書を参照。

const id = () => uuid('id').primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at('created_at').notNull().defaultNow();

// ---- Better Auth が管理するテーブル ----

export const users = pgTable('users', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  /** 運営者の権限。scripts/operator.ts でだけ付け外しする */
  isOperator: boolean('is_operator').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

export const sessions = pgTable('sessions', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: at('expires_at').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: createdAt(),
  updatedAt: at('updated_at').notNull().defaultNow(),
}, (t) => [index().on(t.userId)]);

export const accounts = pgTable('accounts', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: at('access_token_expires_at'),
  refreshTokenExpiresAt: at('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: createdAt(),
  updatedAt: at('updated_at').notNull().defaultNow(),
}, (t) => [index().on(t.userId), unique().on(t.providerId, t.accountId)]);

export const verifications = pgTable('verifications', {
  id: id(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: at('expires_at').notNull(),
  createdAt: createdAt(),
  updatedAt: at('updated_at').notNull().defaultNow(),
}, (t) => [index().on(t.identifier)]);

// ---- 夜空 ----

export const channels = pgTable('channels', {
  id: id(),
  youtubeChannelId: text('youtube_channel_id').unique(),
  /** 先頭の @ を除き、NFC・小文字に正規化した値 */
  handle: text('handle').unique(),
  status: text('status', { enum: ['open', 'hidden', 'closed', 'detached'] }).notNull().default('open'),
  hiddenBy: text('hidden_by', { enum: ['owner', 'operator'] }),
  planeCount: bigint('plane_count', { mode: 'number' }).notNull().default(0),
  specialCount: bigint('special_count', { mode: 'number' }).notNull().default(0),
  missingCount: integer('missing_count').notNull().default(0),
  lastMissedOn: date('last_missed_on'),
  refreshedAt: at('refreshed_at').notNull().defaultNow(),
  nextCheckAt: at('next_check_at').notNull().default(sql`now() + interval '14 days'`),
  createdAt: createdAt(),
  closedAt: at('closed_at'),
  closeReason: text('close_reason', { enum: ['missing', 'expired', 'operator'] }),
  detachedAt: at('detached_at'),
}, (t) => [
  check('channels_status', sql`${t.status} IN ('open', 'hidden', 'closed', 'detached')`),
  check('channels_hidden_by', sql`${t.hiddenBy} IN ('owner', 'operator')`),
  check('channels_close_reason', sql`${t.closeReason} IN ('missing', 'expired', 'operator')`),
  check('channels_youtube_id_cleared', sql`(${t.status} IN ('closed', 'detached')) = (${t.youtubeChannelId} IS NULL)`),
  check('channels_handle_cleared', sql`${t.status} NOT IN ('closed', 'detached') OR ${t.handle} IS NULL`),
  check('channels_detached', sql`${t.status} <> 'detached' OR ${t.detachedAt} IS NOT NULL`),
  check('channels_closed', sql`(${t.status} = 'closed') = (${t.closedAt} IS NOT NULL AND ${t.closeReason} IS NOT NULL)`),
  check('channels_hidden', sql`(${t.status} = 'hidden') = (${t.hiddenBy} IS NOT NULL)`),
  index('channels_next_check').on(t.nextCheckAt).where(sql`${t.status} IN ('open', 'hidden')`),
  index('channels_refreshed').on(t.refreshedAt).where(sql`${t.status} IN ('open', 'hidden')`),
]);

export const registrations = pgTable('registrations', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  channelId: uuid('channel_id').notNull().references(() => channels.id),
  nickname: text('nickname').notNull(),
  createdAt: createdAt(),
}, (t) => [
  check('registrations_nickname', sql`char_length(${t.nickname}) BETWEEN 1 AND 30`),
  unique('registrations_user_channel').on(t.userId, t.channelId),
  index().on(t.channelId),
]);

export const anniversaries = pgTable('anniversaries', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  channelId: uuid('channel_id').notNull().references(() => channels.id),
  slot: smallint('slot').notNull(),
  month: smallint('month').notNull(),
  day: smallint('day').notNull(),
  effectiveFrom: date('effective_from').notNull(),
}, (t) => [
  primaryKey({ columns: [t.userId, t.channelId, t.slot] }),
  unique('anniversaries_date').on(t.userId, t.channelId, t.month, t.day),
  check('anniversaries_slot', sql`${t.slot} BETWEEN 1 AND 3`),
  check('anniversaries_valid_date', sql`${t.month} BETWEEN 1 AND 12 AND ${t.day} BETWEEN 1 AND
    CASE WHEN ${t.month} = 2 THEN 29 WHEN ${t.month} IN (4, 6, 9, 11) THEN 30 ELSE 31 END`),
  index().on(t.channelId),
]);

export const anniversaryChanges = pgTable('anniversary_changes', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  channelId: uuid('channel_id').notNull().references(() => channels.id),
  changedOn: date('changed_on').notNull(),
}, (t) => [
  index('anniversary_changes_latest').on(t.userId, t.channelId, t.changedOn.desc()),
  index().on(t.channelId),
]);

export const planes = pgTable('planes', {
  id: id(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  channelId: uuid('channel_id').notNull().references(() => channels.id),
  requestId: uuid('request_id').notNull(),
  flownOn: date('flown_on').notNull(),
  isSpecial: boolean('is_special').notNull(),
  sortKey: doublePrecision('sort_key').notNull().default(sql`random()`),
}, (t) => [
  unique('planes_once_a_day').on(t.userId, t.channelId, t.flownOn),
  unique('planes_request').on(t.userId, t.requestId),
  index('planes_representatives').on(t.channelId, t.isSpecial, t.sortKey),
]);

// ---- 申請と運用 ----

export const visibilityRequests = pgTable('visibility_requests', {
  id: id(),
  kind: text('kind', { enum: ['hide', 'reopen'] }).notNull(),
  youtubeChannelId: text('youtube_channel_id'),
  channelId: uuid('channel_id').references(() => channels.id),
  code: text('code').notNull().unique(),
  status: text('status', { enum: ['pending', 'verified', 'expired'] }).notNull().default('pending'),
  expiresAt: at('expires_at').notNull().default(sql`now() + interval '72 hours'`),
  createdAt: createdAt(),
}, (t) => [
  check('visibility_requests_kind', sql`${t.kind} IN ('hide', 'reopen')`),
  check('visibility_requests_status', sql`${t.status} IN ('pending', 'verified', 'expired')`),
  check('visibility_requests_youtube_id', sql`(${t.status} = 'pending') = (${t.youtubeChannelId} IS NOT NULL)`),
  check('visibility_requests_channel', sql`(${t.status} = 'verified') = (${t.channelId} IS NOT NULL)`),
]);

export const operatorActions = pgTable('operator_actions', {
  id: id(),
  operatorId: uuid('operator_id').references(() => users.id, { onDelete: 'set null' }),
  channelId: uuid('channel_id').notNull().references(() => channels.id),
  action: text('action', { enum: ['hide', 'reopen', 'close'] }).notNull(),
  reason: text('reason').notNull(),
  createdAt: createdAt(),
}, (t) => [check('operator_actions_action', sql`${t.action} IN ('hide', 'reopen', 'close')`)]);

export const closurePauses = pgTable('closure_pauses', {
  id: id(),
  pausedAt: at('paused_at').notNull().defaultNow(),
  resumedAt: at('resumed_at'),
  resumedBy: uuid('resumed_by').references(() => users.id, { onDelete: 'set null' }),
  reason: text('reason'),
}, (t) => [
  check('closure_pauses_reason', sql`${t.resumedAt} IS NULL OR ${t.reason} IS NOT NULL`),
  uniqueIndex('closure_pauses_single').on(sql`(true)`).where(sql`${t.resumedAt} IS NULL`),
]);

export const youtubeQuotaUsage = pgTable('youtube_quota_usage', {
  quotaDate: date('quota_date').notNull(),
  bucket: text('bucket', { enum: ['search', 'registration', 'visibility', 'operator', 'worker'] }).notNull(),
  units: integer('units').notNull().default(0),
}, (t) => [
  primaryKey({ columns: [t.quotaDate, t.bucket] }),
  check('youtube_quota_usage_bucket', sql`${t.bucket} IN ('search', 'registration', 'visibility', 'operator', 'worker')`),
]);

export const jobHeartbeats = pgTable('job_heartbeats', {
  job: text('job').primaryKey(),
  lastSucceededAt: at('last_succeeded_at').notNull(),
});

/** rate-limiter-flexible が使う。列の形はライブラリの定義に合わせる */
export const rateLimits = pgTable('rate_limits', {
  key: varchar('key', { length: 255 }).primaryKey(),
  points: integer('points').notNull().default(0),
  expire: bigint('expire', { mode: 'number' }),
});
