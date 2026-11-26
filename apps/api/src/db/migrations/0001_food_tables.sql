CREATE TABLE "data_sources" (
	"name" text PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"doi" text,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "food_synonyms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"food_id" uuid NOT NULL,
	"synonym" text NOT NULL,
	CONSTRAINT "food_synonyms_food_synonym_uq" UNIQUE("food_id","synonym")
);
--> statement-breakpoint
CREATE TABLE "foods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"source_id" text NOT NULL,
	"name_da" text NOT NULL,
	"name_en" text,
	"brand" text,
	"category" text,
	"kcal_100g" numeric,
	"protein_100g" numeric,
	"carbs_100g" numeric,
	"fat_100g" numeric,
	"fiber_100g" numeric,
	"sugar_100g" numeric,
	"salt_100g" numeric,
	"extra" jsonb,
	"fetched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "foods_source_source_id_uq" UNIQUE("source","source_id"),
	CONSTRAINT "foods_source_ck" CHECK ("foods"."source" in ('fcdb', 'off', 'custom'))
);
--> statement-breakpoint
CREATE TABLE "portion_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"food_id" uuid,
	"unit" text NOT NULL,
	"grams" numeric NOT NULL,
	CONSTRAINT "portion_units_food_unit_uq" UNIQUE NULLS NOT DISTINCT("food_id","unit"),
	CONSTRAINT "portion_units_grams_ck" CHECK ("portion_units"."grams" > 0)
);
--> statement-breakpoint
ALTER TABLE "food_synonyms" ADD CONSTRAINT "food_synonyms_food_id_foods_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."foods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portion_units" ADD CONSTRAINT "portion_units_food_id_foods_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."foods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "food_synonyms_trgm_idx" ON "food_synonyms" USING gin (f_unaccent(lower("synonym")) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "foods_name_da_trgm_idx" ON "foods" USING gin (f_unaccent(lower("name_da")) gin_trgm_ops);