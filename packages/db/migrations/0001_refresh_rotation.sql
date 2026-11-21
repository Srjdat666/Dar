-- Separate "rotated" (replaced by a newer token, grace window applies) from
-- "revoked" (logout / theft detection — final, never accepted again).
ALTER TABLE refresh_tokens ADD COLUMN rotated_at timestamptz;
--> statement-breakpoint
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id) WHERE revoked_at IS NULL;
