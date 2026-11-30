ALTER TABLE "articles" ADD COLUMN "attrs" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "articles_attrs_idx" ON "articles" USING gin ("attrs");