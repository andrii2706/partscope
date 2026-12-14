CREATE TABLE "clients" (
	"id" serial PRIMARY KEY NOT NULL,
	"station_id" integer NOT NULL,
	"kind" text DEFAULT 'private' NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"email" text,
	"city" text,
	"notes" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"discount_pct" numeric(5, 2) DEFAULT 0 NOT NULL,
	"linked_station_id" integer,
	"sms_consent" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_cars" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"modification_id" integer,
	"title" text,
	"vin" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cars" ADD COLUMN "client_id" integer;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_linked_station_id_stations_id_fk" FOREIGN KEY ("linked_station_id") REFERENCES "public"."stations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_cars" ADD CONSTRAINT "user_cars_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_cars" ADD CONSTRAINT "user_cars_modification_id_vehicle_modifications_id_fk" FOREIGN KEY ("modification_id") REFERENCES "public"."vehicle_modifications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clients_station_name_idx" ON "clients" USING btree ("station_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "clients_station_phone_uq" ON "clients" USING btree ("station_id","phone") WHERE "clients"."phone" is not null;--> statement-breakpoint
CREATE INDEX "user_cars_user_idx" ON "user_cars" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "cars" ADD CONSTRAINT "cars_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cars_client_idx" ON "cars" USING btree ("client_id");--> statement-breakpoint
-- Дані: клієнти СТО з телефонів власників авто. Телефон нормалізується правилом normalizePhone (server/src/lib/phone.ts):
-- лише цифри; 0XXXXXXXXX → +380XXXXXXXXX; 80XXXXXXXXX → +380XXXXXXXXX; 380… — рівно 12 цифр; інакше 8–15 цифр → +<цифри>.
-- Авто без телефону чи з некоректним номером лишаються без клієнта (owner_name/owner_phone не змінюються).
-- Ім'я — з найновішого авто, де воно вказане; немає імені — сам телефон.
INSERT INTO "clients" ("station_id", "kind", "name", "phone")
SELECT DISTINCT ON (c.station_id, p.phone) c.station_id, 'private', coalesce(nullif(trim(c.owner_name), ''), p.phone), p.phone
FROM "cars" c
JOIN "stations" s ON s.id = c.station_id AND s.kind = 'sto'
CROSS JOIN LATERAL (SELECT (SELECT CASE
    WHEN d ~ '^0[0-9]{9}$' THEN '+38' || d
    WHEN d ~ '^80[0-9]{9}$' THEN '+3' || d
    WHEN d LIKE '380%' AND length(d) <> 12 THEN NULL
    WHEN length(d) BETWEEN 8 AND 15 THEN '+' || d
  END FROM (SELECT regexp_replace(coalesce(c.owner_phone, ''), '[^0-9]', '', 'g') AS d) AS phone_digits) AS phone) p
WHERE p.phone IS NOT NULL
ORDER BY c.station_id, p.phone, (nullif(trim(c.owner_name), '') IS NULL), c.created_at DESC
ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE "cars" c SET "client_id" = cl.id
FROM "clients" cl
WHERE cl.station_id = c.station_id AND c.client_id IS NULL AND cl.phone = (SELECT CASE
    WHEN d ~ '^0[0-9]{9}$' THEN '+38' || d
    WHEN d ~ '^80[0-9]{9}$' THEN '+3' || d
    WHEN d LIKE '380%' AND length(d) <> 12 THEN NULL
    WHEN length(d) BETWEEN 8 AND 15 THEN '+' || d
  END FROM (SELECT regexp_replace(coalesce(c.owner_phone, ''), '[^0-9]', '', 'g') AS d) AS phone_digits);