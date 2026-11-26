ALTER TABLE "weight_logs" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "weight_logs" CASCADE;--> statement-breakpoint
ALTER TABLE "profiles" DROP CONSTRAINT "profiles_sex_ck";--> statement-breakpoint
ALTER TABLE "profiles" DROP CONSTRAINT "profiles_goal_ck";--> statement-breakpoint
ALTER TABLE "profiles" DROP CONSTRAINT "profiles_pace_ck";--> statement-breakpoint
ALTER TABLE "profiles" ALTER COLUMN "kcal_target" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ALTER COLUMN "protein_g_target" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "sex";--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "birth_year";--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "height_cm";--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "activity_factor";--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "goal";--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "pace_kg_per_week";--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "carbs_g_target";--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "fat_g_target";--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_kcal_target_ck" CHECK ("profiles"."kcal_target" between 1200 and 6000);--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_protein_target_ck" CHECK ("profiles"."protein_g_target" between 20 and 400);