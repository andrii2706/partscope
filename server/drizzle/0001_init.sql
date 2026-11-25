CREATE TABLE "article_crosses" (
	"article_id" integer NOT NULL,
	"analog_id" integer NOT NULL,
	"source" text DEFAULT 'seed' NOT NULL,
	CONSTRAINT "article_crosses_article_id_analog_id_pk" PRIMARY KEY("article_id","analog_id")
);
--> statement-breakpoint
CREATE TABLE "articles" (
	"id" serial PRIMARY KEY NOT NULL,
	"brand" text NOT NULL,
	"number" text NOT NULL,
	"number_normalized" text NOT NULL,
	"part_type_id" integer NOT NULL,
	"name" text NOT NULL,
	"side" text,
	"axle" text,
	"is_oem" boolean DEFAULT false NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"specs" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "fitments" (
	"article_id" integer NOT NULL,
	"modification_id" integer NOT NULL,
	CONSTRAINT "fitments_article_id_modification_id_pk" PRIMARY KEY("article_id","modification_id")
);
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" serial PRIMARY KEY NOT NULL,
	"article_id" integer NOT NULL,
	"supplier" text NOT NULL,
	"price_uah" numeric(10, 2) NOT NULL,
	"quantity" integer DEFAULT 0 NOT NULL,
	"delivery_days" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "part_aliases" (
	"id" serial PRIMARY KEY NOT NULL,
	"part_type_id" integer NOT NULL,
	"alias" text NOT NULL,
	"normalized" text NOT NULL,
	"kind" text DEFAULT 'folk' NOT NULL,
	"weight" numeric(3, 2) DEFAULT 1 NOT NULL,
	"source" text DEFAULT 'seed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "part_types" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"name_en" text,
	"category_id" integer NOT NULL,
	"has_side" boolean DEFAULT false NOT NULL,
	"has_axle" boolean DEFAULT false NOT NULL,
	"description" text,
	CONSTRAINT "part_types_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "search_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"query" text NOT NULL,
	"query_type" text NOT NULL,
	"resolved_via" text NOT NULL,
	"resolved_part_type_id" integer,
	"modification_id" integer,
	"result_count" integer DEFAULT 0 NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"reviewed" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_makes" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"wmi" text[] DEFAULT '{}'::text[] NOT NULL,
	CONSTRAINT "vehicle_makes_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "vehicle_models" (
	"id" serial PRIMARY KEY NOT NULL,
	"make_id" integer NOT NULL,
	"name" text NOT NULL,
	"generation" text,
	"year_from" integer NOT NULL,
	"year_to" integer,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"vin_codes" text[] DEFAULT '{}'::text[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_modifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"model_id" integer NOT NULL,
	"name" text NOT NULL,
	"engine_family" text,
	"fuel" text NOT NULL,
	"power_hp" integer,
	"displacement_cc" integer,
	"year_from" integer NOT NULL,
	"year_to" integer
);
--> statement-breakpoint
ALTER TABLE "article_crosses" ADD CONSTRAINT "article_crosses_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "article_crosses" ADD CONSTRAINT "article_crosses_analog_id_articles_id_fk" FOREIGN KEY ("analog_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_part_type_id_part_types_id_fk" FOREIGN KEY ("part_type_id") REFERENCES "public"."part_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fitments" ADD CONSTRAINT "fitments_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fitments" ADD CONSTRAINT "fitments_modification_id_vehicle_modifications_id_fk" FOREIGN KEY ("modification_id") REFERENCES "public"."vehicle_modifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_aliases" ADD CONSTRAINT "part_aliases_part_type_id_part_types_id_fk" FOREIGN KEY ("part_type_id") REFERENCES "public"."part_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_types" ADD CONSTRAINT "part_types_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "search_logs" ADD CONSTRAINT "search_logs_resolved_part_type_id_part_types_id_fk" FOREIGN KEY ("resolved_part_type_id") REFERENCES "public"."part_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "search_logs" ADD CONSTRAINT "search_logs_modification_id_vehicle_modifications_id_fk" FOREIGN KEY ("modification_id") REFERENCES "public"."vehicle_modifications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_make_id_vehicle_makes_id_fk" FOREIGN KEY ("make_id") REFERENCES "public"."vehicle_makes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_modifications" ADD CONSTRAINT "vehicle_modifications_model_id_vehicle_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."vehicle_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "articles_brand_number_uq" ON "articles" USING btree ("brand","number_normalized");--> statement-breakpoint
CREATE INDEX "articles_number_idx" ON "articles" USING btree ("number_normalized");--> statement-breakpoint
CREATE INDEX "articles_number_trgm" ON "articles" USING gin ("number_normalized" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "articles_part_type_idx" ON "articles" USING btree ("part_type_id");--> statement-breakpoint
CREATE INDEX "fitments_mod_idx" ON "fitments" USING btree ("modification_id");--> statement-breakpoint
CREATE INDEX "offers_article_idx" ON "offers" USING btree ("article_id");--> statement-breakpoint
CREATE UNIQUE INDEX "part_aliases_type_norm_uq" ON "part_aliases" USING btree ("part_type_id","normalized");--> statement-breakpoint
CREATE INDEX "part_aliases_norm_trgm" ON "part_aliases" USING gin ("normalized" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "search_logs_created_idx" ON "search_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "vehicle_models_make_idx" ON "vehicle_models" USING btree ("make_id");--> statement-breakpoint
CREATE INDEX "vehicle_mods_model_idx" ON "vehicle_modifications" USING btree ("model_id");