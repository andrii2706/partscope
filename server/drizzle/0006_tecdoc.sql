CREATE TABLE "tecdoc_enrichment" (
	"article_id" integer PRIMARY KEY NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text NOT NULL,
	"message" text,
	"oem_count" integer DEFAULT 0 NOT NULL,
	"linkage_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tecdoc_linkages" (
	"id" serial PRIMARY KEY NOT NULL,
	"article_id" integer NOT NULL,
	"target_id" integer NOT NULL,
	"make" text NOT NULL,
	"model" text NOT NULL,
	"description" text,
	"year_from" integer,
	"year_to" integer,
	"kw" integer
);
--> statement-breakpoint
ALTER TABLE "fitments" ADD COLUMN "source" text DEFAULT 'seed' NOT NULL;--> statement-breakpoint
ALTER TABLE "tecdoc_enrichment" ADD CONSTRAINT "tecdoc_enrichment_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tecdoc_linkages" ADD CONSTRAINT "tecdoc_linkages_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tecdoc_linkages_uq" ON "tecdoc_linkages" USING btree ("article_id","target_id");--> statement-breakpoint
CREATE INDEX "tecdoc_linkages_article_idx" ON "tecdoc_linkages" USING btree ("article_id");