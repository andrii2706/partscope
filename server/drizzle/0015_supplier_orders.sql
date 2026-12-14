CREATE TABLE "supplier_order_lines" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"stock_item_id" integer,
	"article_id" integer,
	"brand" text,
	"number" text,
	"name" text NOT NULL,
	"qty" integer NOT NULL,
	"price_uah" numeric(10, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"supplier_station_id" integer NOT NULL,
	"client_id" integer,
	"buyer_station_id" integer,
	"estimate_id" integer,
	"booking_id" integer,
	"status" text DEFAULT 'new' NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "supplier_order_lines" ADD CONSTRAINT "supplier_order_lines_order_id_supplier_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."supplier_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_order_lines" ADD CONSTRAINT "supplier_order_lines_stock_item_id_stock_items_id_fk" FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_order_lines" ADD CONSTRAINT "supplier_order_lines_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_orders" ADD CONSTRAINT "supplier_orders_supplier_station_id_stations_id_fk" FOREIGN KEY ("supplier_station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_orders" ADD CONSTRAINT "supplier_orders_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_orders" ADD CONSTRAINT "supplier_orders_buyer_station_id_stations_id_fk" FOREIGN KEY ("buyer_station_id") REFERENCES "public"."stations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_orders" ADD CONSTRAINT "supplier_orders_estimate_id_estimates_id_fk" FOREIGN KEY ("estimate_id") REFERENCES "public"."estimates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_orders" ADD CONSTRAINT "supplier_orders_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_order_lines_order_idx" ON "supplier_order_lines" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "supplier_order_lines_stock_item_idx" ON "supplier_order_lines" USING btree ("stock_item_id");--> statement-breakpoint
CREATE INDEX "supplier_orders_station_created_idx" ON "supplier_orders" USING btree ("supplier_station_id","created_at");--> statement-breakpoint
CREATE INDEX "supplier_orders_client_idx" ON "supplier_orders" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "supplier_orders_estimate_idx" ON "supplier_orders" USING btree ("estimate_id");--> statement-breakpoint
CREATE INDEX "supplier_orders_booking_idx" ON "supplier_orders" USING btree ("booking_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_order_id_supplier_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."supplier_orders"("id") ON DELETE set null ON UPDATE no action;