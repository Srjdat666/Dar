-- Fix: the original CHECK coalesced NULL to '' and so evaluated FALSE for NULL, which made every
-- nullable localized_text column (properties.address, agent_profiles.agency_name/bio) impossible to leave empty.
-- NOT NULL columns (title, description, cities.name, amenities.name) still reject NULL via their column constraint.
ALTER DOMAIN localized_text DROP CONSTRAINT localized_text_check;
--> statement-breakpoint
ALTER DOMAIN localized_text ADD CONSTRAINT localized_text_check CHECK (
  VALUE IS NULL OR (
    jsonb_typeof(VALUE) = 'object'
    AND length(btrim(coalesce(VALUE->>'ar', ''))) > 0
    AND length(btrim(coalesce(VALUE->>'en', ''))) > 0
  )
);
