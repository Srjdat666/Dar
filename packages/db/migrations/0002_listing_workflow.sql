-- Listing moderation workflow: draft → pending_review → published | (rejected → draft).
ALTER TABLE properties ADD COLUMN submitted_at timestamptz;
--> statement-breakpoint
ALTER TABLE properties ADD COLUMN reviewed_at timestamptz;
--> statement-breakpoint
ALTER TABLE properties ADD COLUMN reviewed_by uuid REFERENCES users(id);
--> statement-breakpoint
-- Moderator's note to the agent on rejection (free text, in whichever language the admin wrote it).
ALTER TABLE properties ADD COLUMN review_note text;
--> statement-breakpoint
CREATE INDEX properties_review_queue_idx ON properties (submitted_at) WHERE status = 'pending_review';
--> statement-breakpoint
-- Media: size & dimensions recorded at confirm time; cap per listing enforced in the API.
ALTER TABLE property_media ADD COLUMN size_bytes integer;
