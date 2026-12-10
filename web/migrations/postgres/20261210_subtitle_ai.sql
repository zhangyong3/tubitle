-- Generated with drizzle-kit from the dialect schema; additive tables only.
CREATE TABLE "subtitle_translation" (
	"id" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"input" text NOT NULL,
	"model" text NOT NULL,
	"result" text DEFAULT '[]' NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease_token" text,
	"lease_until" timestamp,
	"retry_at" timestamp NOT NULL,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL
);
CREATE TABLE "subtitle_translation_access" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"translation_id" text NOT NULL,
	"charge_id" text NOT NULL,
	"status" text NOT NULL,
	"credits" integer NOT NULL,
	"created_at" timestamp NOT NULL
);
ALTER TABLE "subtitle_translation_access" ADD CONSTRAINT "subtitle_translation_access_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "idx_subtitle_translation_pending" ON "subtitle_translation" USING btree ("status","retry_at");
CREATE INDEX "idx_subtitle_access_job" ON "subtitle_translation_access" USING btree ("translation_id","status");
