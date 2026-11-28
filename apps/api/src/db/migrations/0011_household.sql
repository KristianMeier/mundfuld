CREATE TABLE "household_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"inviter_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "household_invitations_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "household_members" (
	"user_id" text PRIMARY KEY NOT NULL,
	"household_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "households" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shared_meal_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shared_meal_id" uuid NOT NULL,
	"food_id" uuid NOT NULL,
	"grams" numeric NOT NULL,
	"unit" text,
	"unit_count" numeric,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "shared_meal_items_grams_ck" CHECK ("shared_meal_items"."grams" > 0 and "shared_meal_items"."grams" <= 5000)
);
--> statement-breakpoint
CREATE TABLE "shared_meals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_user_id" text NOT NULL,
	"to_user_id" text NOT NULL,
	"date" date NOT NULL,
	"meal" text NOT NULL,
	"claimed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "shared_meals_meal_ck" CHECK ("shared_meals"."meal" in ('breakfast', 'lunch', 'dinner', 'snack')),
	CONSTRAINT "shared_meals_not_self_ck" CHECK ("shared_meals"."from_user_id" <> "shared_meals"."to_user_id")
);
--> statement-breakpoint
ALTER TABLE "household_invitations" ADD CONSTRAINT "household_invitations_inviter_id_users_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_meal_items" ADD CONSTRAINT "shared_meal_items_shared_meal_id_shared_meals_id_fk" FOREIGN KEY ("shared_meal_id") REFERENCES "public"."shared_meals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_meal_items" ADD CONSTRAINT "shared_meal_items_food_id_foods_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."foods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_meals" ADD CONSTRAINT "shared_meals_from_user_id_users_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_meals" ADD CONSTRAINT "shared_meals_to_user_id_users_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "household_invitations_inviter_idx" ON "household_invitations" USING btree ("inviter_id");--> statement-breakpoint
CREATE INDEX "household_members_household_idx" ON "household_members" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "shared_meal_items_meal_idx" ON "shared_meal_items" USING btree ("shared_meal_id");--> statement-breakpoint
CREATE INDEX "shared_meals_to_user_idx" ON "shared_meals" USING btree ("to_user_id","expires_at");--> statement-breakpoint
CREATE INDEX "shared_meals_from_user_idx" ON "shared_meals" USING btree ("from_user_id");