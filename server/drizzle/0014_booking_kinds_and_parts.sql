CREATE TABLE "booking_part_suggestions" (
	"id" serial PRIMARY KEY NOT NULL,
	"booking_id" integer NOT NULL,
	"source" text NOT NULL,
	"part_type_id" integer,
	"article_id" integer,
	"label" text NOT NULL,
	"side" text,
	"axle" text,
	"qty" numeric(10, 2) DEFAULT 1 NOT NULL,
	"confidence" numeric(4, 3) DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "kind" text DEFAULT 'maintenance' NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "problem" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "mileage_km" integer;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "modification_id" integer;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "vin" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "parts_status" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "suggestion_state" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "client_id" integer;--> statement-breakpoint
ALTER TABLE "booking_part_suggestions" ADD CONSTRAINT "booking_part_suggestions_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_part_suggestions" ADD CONSTRAINT "booking_part_suggestions_part_type_id_part_types_id_fk" FOREIGN KEY ("part_type_id") REFERENCES "public"."part_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_part_suggestions" ADD CONSTRAINT "booking_part_suggestions_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_part_suggestions_booking_idx" ON "booking_part_suggestions" USING btree ("booking_id");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_modification_id_vehicle_modifications_id_fk" FOREIGN KEY ("modification_id") REFERENCES "public"."vehicle_modifications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_client_idx" ON "bookings" USING btree ("client_id");--> statement-breakpoint
-- Клієнт запису: з картки авто, до якого запис уже прив'язаний
UPDATE "bookings" SET "client_id" = "cars"."client_id" FROM "cars" WHERE "bookings"."car_id" = "cars"."id" AND "cars"."station_id" = "bookings"."station_id" AND "bookings"."client_id" IS NULL AND "cars"."client_id" IS NOT NULL;
