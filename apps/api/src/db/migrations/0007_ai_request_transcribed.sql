-- M5: a voice logging first stores the transcript (/transcribe, status transcribed); the following
-- parse reuses that row (status pending -> ok/no_items/error), so it counts as one AI request.
ALTER TABLE "ai_requests" DROP CONSTRAINT "ai_requests_status_ck";--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_status_ck" CHECK ("ai_requests"."status" in ('pending', 'transcribed', 'ok', 'no_items', 'error'));