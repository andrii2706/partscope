CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"station_id" integer NOT NULL,
	"booking_id" integer,
	"event" text NOT NULL,
	"audience" text NOT NULL,
	"channel" text NOT NULL,
	"recipient" text NOT NULL,
	"text" text NOT NULL,
	"buttons" jsonb,
	"provider" text NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"external_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "notify" jsonb DEFAULT '{"newBookingTelegram":true,"newBookingSms":false,"smsPhone":null,"clientSms":false}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "telegram_chat_id" text;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "telegram_chat_title" text;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "telegram_link_code" text;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_station_created_idx" ON "notifications" USING btree ("station_id","created_at");--> statement-breakpoint
ALTER TABLE "stations" ADD CONSTRAINT "stations_telegram_link_code_unique" UNIQUE("telegram_link_code");