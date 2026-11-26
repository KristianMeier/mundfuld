ALTER TABLE "ai_requests" DROP CONSTRAINT "ai_requests_status_ck";--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_status_ck" CHECK ("ai_requests"."status" in ('pending', 'ok', 'no_items', 'error'));--> statement-breakpoint
-- Hand-written (drizzle-kit does not manage functions). Reserves one AI request slot for a user
-- if fewer than p_limit requests exist in the last 24 hours, and returns the new row id (NULL when
-- the limit is reached). The per-user advisory lock serialises concurrent reservations; because
-- each statement in a VOLATILE plpgsql function takes a fresh snapshot (READ COMMITTED), the
-- count sees every reservation committed before the lock was granted. One statement for the
-- caller, so it works with the neon-http driver (no interactive transactions).
CREATE OR REPLACE FUNCTION "reserve_ai_request"(
	p_user_id text,
	p_input_modes text[],
	p_transcript text,
	p_model text,
	p_limit integer
) RETURNS uuid
LANGUAGE plpgsql
VOLATILE
AS $$
DECLARE
	new_id uuid;
BEGIN
	PERFORM pg_advisory_xact_lock(hashtextextended('ai_requests:' || p_user_id, 0));
	INSERT INTO "ai_requests" ("user_id", "input_modes", "transcript", "model", "latency_ms", "status")
	SELECT p_user_id, p_input_modes, p_transcript, p_model, 0, 'pending'
	WHERE (
		SELECT count(*) FROM "ai_requests"
		WHERE "user_id" = p_user_id AND "created_at" > now() - interval '24 hours'
	) < p_limit
	RETURNING "id" INTO new_id;
	RETURN new_id;
END;
$$;
