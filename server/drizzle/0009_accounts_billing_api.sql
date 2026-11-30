CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner_type" text NOT NULL,
	"owner_id" integer NOT NULL,
	"product" text NOT NULL,
	"title" text NOT NULL,
	"amount_uah" integer NOT NULL,
	"grant" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"provider" text NOT NULL,
	"provider_ref" text,
	"created_by_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "search_charges" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"query" text NOT NULL,
	"query_key" text NOT NULL,
	"kind" text NOT NULL,
	"user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "search_wallets" (
	"owner" text PRIMARY KEY NOT NULL,
	"free_used" integer DEFAULT 0 NOT NULL,
	"credits" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "station_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "kind" text DEFAULT 'sto' NOT NULL;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "trial_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "subscription_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "api_config" jsonb;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "search_charges" ADD CONSTRAINT "search_charges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payments_owner_idx" ON "payments" USING btree ("owner_type","owner_id");--> statement-breakpoint
CREATE INDEX "search_charges_owner_idx" ON "search_charges" USING btree ("owner","created_at");--> statement-breakpoint
-- Наявні СТО отримують пробний період, щоб пошук у кабінеті не вимкнувся одразу після оновлення
UPDATE "stations" SET "trial_until" = now() + interval '14 days' WHERE "trial_until" IS NULL;
