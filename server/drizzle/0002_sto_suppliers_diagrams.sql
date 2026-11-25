CREATE TABLE "bookings" (
	"id" serial PRIMARY KEY NOT NULL,
	"station_id" integer NOT NULL,
	"car_id" integer,
	"client_name" text NOT NULL,
	"client_phone" text NOT NULL,
	"car_text" text,
	"comment" text,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cars" (
	"id" serial PRIMARY KEY NOT NULL,
	"station_id" integer NOT NULL,
	"plate" text,
	"vin" text,
	"modification_id" integer,
	"title" text NOT NULL,
	"year" integer,
	"mileage_km" integer,
	"owner_name" text,
	"owner_phone" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "diagram_hotspots" (
	"id" serial PRIMARY KEY NOT NULL,
	"diagram_id" integer NOT NULL,
	"label" text NOT NULL,
	"x" real NOT NULL,
	"y" real NOT NULL,
	"part_type_id" integer,
	"oem_number" text,
	"side" text,
	"axle" text
);
--> statement-breakpoint
CREATE TABLE "diagrams" (
	"id" serial PRIMARY KEY NOT NULL,
	"model_id" integer,
	"title" text NOT NULL,
	"image_url" text NOT NULL,
	"source" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "station_suppliers" (
	"station_id" integer NOT NULL,
	"supplier_id" integer NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	CONSTRAINT "station_suppliers_station_id_supplier_id_pk" PRIMARY KEY("station_id","supplier_id")
);
--> statement-breakpoint
CREATE TABLE "stations" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"city" text,
	"address" text,
	"phone" text,
	"timezone" text DEFAULT 'Europe/Kyiv' NOT NULL,
	"work_hours" jsonb NOT NULL,
	"slot_minutes" integer DEFAULT 60 NOT NULL,
	"bays" integer DEFAULT 1 NOT NULL,
	"booking_days_ahead" integer DEFAULT 14 NOT NULL,
	"online_booking" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stations_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"station_id" integer,
	"city" text,
	"phone" text,
	"website" text,
	"description" text,
	"connector" text DEFAULT 'feed' NOT NULL,
	"feed_url" text,
	"feed_format" text DEFAULT 'csv' NOT NULL,
	"feed_mapping" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"credentials_enc" text,
	"default_delivery_days" integer DEFAULT 1 NOT NULL,
	"sync_every_hours" integer DEFAULT 6 NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_sync_status" text,
	"last_sync_message" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"station_id" integer NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'staff' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
-- Старі демо-пропозиції мали постачальника текстом; вони перестворюються командою db:seed
DELETE FROM "offers";--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "supplier_id" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_car_id_cars_id_fk" FOREIGN KEY ("car_id") REFERENCES "public"."cars"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cars" ADD CONSTRAINT "cars_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cars" ADD CONSTRAINT "cars_modification_id_vehicle_modifications_id_fk" FOREIGN KEY ("modification_id") REFERENCES "public"."vehicle_modifications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagram_hotspots" ADD CONSTRAINT "diagram_hotspots_diagram_id_diagrams_id_fk" FOREIGN KEY ("diagram_id") REFERENCES "public"."diagrams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagram_hotspots" ADD CONSTRAINT "diagram_hotspots_part_type_id_part_types_id_fk" FOREIGN KEY ("part_type_id") REFERENCES "public"."part_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagrams" ADD CONSTRAINT "diagrams_model_id_vehicle_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."vehicle_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_suppliers" ADD CONSTRAINT "station_suppliers_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_suppliers" ADD CONSTRAINT "station_suppliers_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_station_start_idx" ON "bookings" USING btree ("station_id","start_at");--> statement-breakpoint
CREATE INDEX "cars_station_idx" ON "cars" USING btree ("station_id");--> statement-breakpoint
CREATE INDEX "hotspots_diagram_idx" ON "diagram_hotspots" USING btree ("diagram_id");--> statement-breakpoint
CREATE INDEX "hotspots_part_type_idx" ON "diagram_hotspots" USING btree ("part_type_id");--> statement-breakpoint
CREATE INDEX "diagrams_model_idx" ON "diagrams" USING btree ("model_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "suppliers_station_idx" ON "suppliers" USING btree ("station_id");--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "offers_article_supplier_uq" ON "offers" USING btree ("article_id","supplier_id");--> statement-breakpoint
ALTER TABLE "offers" DROP COLUMN "supplier";