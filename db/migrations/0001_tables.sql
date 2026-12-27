CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_provider_id_account_id_unique" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "anniversaries" (
	"user_id" uuid NOT NULL,
	"channel_id" uuid NOT NULL,
	"slot" smallint NOT NULL,
	"month" smallint NOT NULL,
	"day" smallint NOT NULL,
	"effective_from" date NOT NULL,
	CONSTRAINT "anniversaries_user_id_channel_id_slot_pk" PRIMARY KEY("user_id","channel_id","slot"),
	CONSTRAINT "anniversaries_date" UNIQUE("user_id","channel_id","month","day"),
	CONSTRAINT "anniversaries_slot" CHECK ("anniversaries"."slot" BETWEEN 1 AND 3),
	CONSTRAINT "anniversaries_valid_date" CHECK ("anniversaries"."month" BETWEEN 1 AND 12 AND "anniversaries"."day" BETWEEN 1 AND
    CASE WHEN "anniversaries"."month" = 2 THEN 29 WHEN "anniversaries"."month" IN (4, 6, 9, 11) THEN 30 ELSE 31 END)
);
--> statement-breakpoint
CREATE TABLE "anniversary_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"channel_id" uuid NOT NULL,
	"changed_on" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "channels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"youtube_channel_id" text,
	"handle" text,
	"status" text DEFAULT 'open' NOT NULL,
	"hidden_by" text,
	"plane_count" bigint DEFAULT 0 NOT NULL,
	"special_count" bigint DEFAULT 0 NOT NULL,
	"missing_count" integer DEFAULT 0 NOT NULL,
	"last_missed_on" date,
	"refreshed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_check_at" timestamp with time zone DEFAULT now() + interval '14 days' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"close_reason" text,
	"detached_at" timestamp with time zone,
	CONSTRAINT "channels_youtube_channel_id_unique" UNIQUE("youtube_channel_id"),
	CONSTRAINT "channels_handle_unique" UNIQUE("handle"),
	CONSTRAINT "channels_status" CHECK ("channels"."status" IN ('open', 'hidden', 'closed', 'detached')),
	CONSTRAINT "channels_hidden_by" CHECK ("channels"."hidden_by" IN ('owner', 'operator')),
	CONSTRAINT "channels_close_reason" CHECK ("channels"."close_reason" IN ('missing', 'expired', 'operator')),
	CONSTRAINT "channels_youtube_id_cleared" CHECK (("channels"."status" IN ('closed', 'detached')) = ("channels"."youtube_channel_id" IS NULL)),
	CONSTRAINT "channels_handle_cleared" CHECK ("channels"."status" NOT IN ('closed', 'detached') OR "channels"."handle" IS NULL),
	CONSTRAINT "channels_detached" CHECK ("channels"."status" <> 'detached' OR "channels"."detached_at" IS NOT NULL),
	CONSTRAINT "channels_closed" CHECK (("channels"."status" = 'closed') = ("channels"."closed_at" IS NOT NULL AND "channels"."close_reason" IS NOT NULL)),
	CONSTRAINT "channels_hidden" CHECK (("channels"."status" = 'hidden') = ("channels"."hidden_by" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "closure_pauses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"paused_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resumed_at" timestamp with time zone,
	"resumed_by" uuid,
	"reason" text,
	CONSTRAINT "closure_pauses_reason" CHECK ("closure_pauses"."resumed_at" IS NULL OR "closure_pauses"."reason" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "job_heartbeats" (
	"job" text PRIMARY KEY NOT NULL,
	"last_succeeded_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operator_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operator_id" uuid,
	"channel_id" uuid NOT NULL,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operator_actions_action" CHECK ("operator_actions"."action" IN ('hide', 'reopen', 'close'))
);
--> statement-breakpoint
CREATE TABLE "planes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"channel_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"flown_on" date NOT NULL,
	"is_special" boolean NOT NULL,
	"sort_key" double precision DEFAULT random() NOT NULL,
	CONSTRAINT "planes_once_a_day" UNIQUE("user_id","channel_id","flown_on"),
	CONSTRAINT "planes_request" UNIQUE("user_id","request_id")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" varchar(255) PRIMARY KEY NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"expire" bigint
);
--> statement-breakpoint
CREATE TABLE "registrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"channel_id" uuid NOT NULL,
	"nickname" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registrations_user_channel" UNIQUE("user_id","channel_id"),
	CONSTRAINT "registrations_nickname" CHECK (char_length("registrations"."nickname") BETWEEN 1 AND 30)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visibility_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"youtube_channel_id" text,
	"channel_id" uuid,
	"code" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone DEFAULT now() + interval '72 hours' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visibility_requests_code_unique" UNIQUE("code"),
	CONSTRAINT "visibility_requests_kind" CHECK ("visibility_requests"."kind" IN ('hide', 'reopen')),
	CONSTRAINT "visibility_requests_status" CHECK ("visibility_requests"."status" IN ('pending', 'verified', 'expired')),
	CONSTRAINT "visibility_requests_youtube_id" CHECK (("visibility_requests"."status" = 'pending') = ("visibility_requests"."youtube_channel_id" IS NOT NULL)),
	CONSTRAINT "visibility_requests_channel" CHECK (("visibility_requests"."status" = 'verified') = ("visibility_requests"."channel_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "youtube_quota_usage" (
	"quota_date" date NOT NULL,
	"bucket" text NOT NULL,
	"units" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "youtube_quota_usage_quota_date_bucket_pk" PRIMARY KEY("quota_date","bucket"),
	CONSTRAINT "youtube_quota_usage_bucket" CHECK ("youtube_quota_usage"."bucket" IN ('search', 'registration', 'worker'))
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anniversaries" ADD CONSTRAINT "anniversaries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anniversaries" ADD CONSTRAINT "anniversaries_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anniversary_changes" ADD CONSTRAINT "anniversary_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anniversary_changes" ADD CONSTRAINT "anniversary_changes_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closure_pauses" ADD CONSTRAINT "closure_pauses_resumed_by_users_id_fk" FOREIGN KEY ("resumed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operator_actions" ADD CONSTRAINT "operator_actions_operator_id_users_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operator_actions" ADD CONSTRAINT "operator_actions_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planes" ADD CONSTRAINT "planes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planes" ADD CONSTRAINT "planes_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visibility_requests" ADD CONSTRAINT "visibility_requests_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_user_id_index" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "anniversaries_channel_id_index" ON "anniversaries" USING btree ("channel_id");--> statement-breakpoint
CREATE INDEX "anniversary_changes_latest" ON "anniversary_changes" USING btree ("user_id","channel_id","changed_on" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "anniversary_changes_channel_id_index" ON "anniversary_changes" USING btree ("channel_id");--> statement-breakpoint
CREATE INDEX "channels_next_check" ON "channels" USING btree ("next_check_at") WHERE "channels"."status" IN ('open', 'hidden');--> statement-breakpoint
CREATE INDEX "channels_refreshed" ON "channels" USING btree ("refreshed_at") WHERE "channels"."status" IN ('open', 'hidden');--> statement-breakpoint
CREATE UNIQUE INDEX "closure_pauses_single" ON "closure_pauses" USING btree ((true)) WHERE "closure_pauses"."resumed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "planes_representatives" ON "planes" USING btree ("channel_id","is_special","sort_key");--> statement-breakpoint
CREATE INDEX "registrations_channel_id_index" ON "registrations" USING btree ("channel_id");--> statement-breakpoint
CREATE INDEX "sessions_user_id_index" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verifications_identifier_index" ON "verifications" USING btree ("identifier");