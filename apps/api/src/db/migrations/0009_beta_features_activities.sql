CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"date" date NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"sport" text NOT NULL,
	"duration_s" integer NOT NULL,
	"kcal" integer,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activities_user_started_uq" UNIQUE("user_id","started_at"),
	CONSTRAINT "activities_source_ck" CHECK ("activities"."source" in ('fit', 'demo')),
	CONSTRAINT "activities_duration_ck" CHECK ("activities"."duration_s" between 1 and 172800),
	CONSTRAINT "activities_kcal_ck" CHECK ("activities"."kcal" between 0 and 15000),
	CONSTRAINT "activities_sport_ck" CHECK (char_length("activities"."sport") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "beta_features" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_user_date_idx" ON "activities" USING btree ("user_id","date");