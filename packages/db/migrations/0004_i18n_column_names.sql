-- Naming convention: every bilingual JSONB column ends in `_i18n` ({"ar": …, "en": …}).
-- RENAME COLUMN is metadata-only: generated tsvectors, expression indexes (slug/title trigram) and
-- CHECK constraints are stored as parse trees and follow the rename automatically.

ALTER TABLE properties RENAME COLUMN title TO title_i18n;
--> statement-breakpoint
ALTER TABLE properties RENAME COLUMN description TO description_i18n;
--> statement-breakpoint
ALTER TABLE properties RENAME COLUMN address TO address_i18n;
--> statement-breakpoint
ALTER TABLE properties RENAME COLUMN slug TO slug_i18n;
--> statement-breakpoint
ALTER TABLE agent_profiles RENAME COLUMN agency_name TO agency_name_i18n;
--> statement-breakpoint
ALTER TABLE agent_profiles RENAME COLUMN bio TO bio_i18n;
--> statement-breakpoint
ALTER TABLE cities RENAME COLUMN name TO name_i18n;
--> statement-breakpoint
ALTER TABLE amenities RENAME COLUMN name TO name_i18n;
--> statement-breakpoint
ALTER TABLE property_media RENAME COLUMN alt TO alt_i18n;
--> statement-breakpoint

-- People's names: at least one language (a buyer registers with the name they type, in one script);
-- the other may be added later. Unlike localized_text, both are not mandatory.
CREATE DOMAIN localized_name AS jsonb CHECK (
  VALUE IS NULL OR (
    jsonb_typeof(VALUE) = 'object'
    AND (length(btrim(coalesce(VALUE->>'ar', ''))) > 0 OR length(btrim(coalesce(VALUE->>'en', ''))) > 0)
  )
);
--> statement-breakpoint
ALTER TABLE users ADD COLUMN full_name_i18n localized_name;
--> statement-breakpoint
-- Backfill: Arabic-script names go under "ar", everything else under "en".
UPDATE users SET full_name_i18n = jsonb_build_object(
  CASE WHEN full_name ~ '[؀-ۿ]' THEN 'ar' ELSE 'en' END,
  btrim(full_name)
);
--> statement-breakpoint
ALTER TABLE users ALTER COLUMN full_name_i18n SET NOT NULL;
--> statement-breakpoint
ALTER TABLE users DROP COLUMN full_name;
--> statement-breakpoint

-- Convenience flag for queries/dashboards; derived, so it can never disagree with translation_source.
-- The authoritative publish guard stays the published_requires_human_review CHECK.
ALTER TABLE properties ADD COLUMN is_machine_translated boolean GENERATED ALWAYS AS (
  translation_source->>'ar' = 'machine' OR translation_source->>'en' = 'machine'
) STORED;
--> statement-breakpoint

-- GIN (jsonb_path_ops) for containment filters, e.g. address_i18n @> '{"en":"Gargaresh"}'.
-- description_i18n is already covered for text search by the search_ar / search_en GIN indexes.
CREATE INDEX properties_title_i18n_gin ON properties USING gin (title_i18n jsonb_path_ops);
--> statement-breakpoint
CREATE INDEX properties_address_i18n_gin ON properties USING gin (address_i18n jsonb_path_ops);
