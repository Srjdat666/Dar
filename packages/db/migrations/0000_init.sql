-- Bilingual real estate core schema. SQL-first: Drizzle can't express domains, EXCLUDE
-- constraints or triggers, so migrations are hand-written and src/schema.ts mirrors them for typing.

CREATE EXTENSION IF NOT EXISTS postgis;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS citext;
--> statement-breakpoint

CREATE TYPE app_locale     AS ENUM ('ar', 'en');
--> statement-breakpoint
CREATE TYPE user_role      AS ENUM ('admin', 'buyer', 'agent');
--> statement-breakpoint
CREATE TYPE listing_type   AS ENUM ('sale', 'rent');
--> statement-breakpoint
CREATE TYPE property_kind  AS ENUM ('apartment', 'villa', 'land', 'office', 'shop', 'building');
--> statement-breakpoint
CREATE TYPE listing_status AS ENUM ('draft', 'pending_review', 'published', 'archived');
--> statement-breakpoint
CREATE TYPE booking_kind   AS ENUM ('viewing', 'rental');
--> statement-breakpoint
CREATE TYPE booking_status AS ENUM ('pending_payment', 'confirmed', 'cancelled', 'completed');
--> statement-breakpoint
CREATE TYPE payment_status AS ENUM ('initiated', 'authorized', 'captured', 'failed', 'refunded');
--> statement-breakpoint
CREATE TYPE escrow_state   AS ENUM ('none', 'held', 'released', 'refunded');
--> statement-breakpoint

-- Both languages required and non-blank: enforced by the database, not only by the app.
CREATE DOMAIN localized_text AS jsonb CHECK (
  jsonb_typeof(VALUE) = 'object'
  AND length(btrim(coalesce(VALUE->>'ar', ''))) > 0
  AND length(btrim(coalesce(VALUE->>'en', ''))) > 0
);
--> statement-breakpoint

-- Who wrote each language: human, or machine (pending review before publish).
CREATE DOMAIN translation_source AS jsonb
  DEFAULT '{"ar":"human","en":"human"}'
  CHECK (
    VALUE->>'ar' IN ('human', 'machine')
    AND VALUE->>'en' IN ('human', 'machine')
  );
--> statement-breakpoint

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint

-- ───────────────────────── Identity ─────────────────────────
CREATE TABLE users (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email             citext UNIQUE NOT NULL,
  phone             text UNIQUE,
  password_hash     text NOT NULL,
  full_name         text NOT NULL,
  role              user_role  NOT NULL DEFAULT 'buyer',
  preferred_locale  app_locale NOT NULL DEFAULT 'ar',
  email_verified_at timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint

CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  family_id   uuid NOT NULL,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);
--> statement-breakpoint

CREATE TABLE agent_profiles (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  agency_name localized_text,
  bio         localized_text,
  license_no  text,
  verified_at timestamptz
);
--> statement-breakpoint

-- ───────────────────────── Lookups (translated once) ─────────────────────────
CREATE TABLE cities (
  id       serial PRIMARY KEY,
  code     text UNIQUE NOT NULL,
  name     localized_text NOT NULL,
  center   geography(Point, 4326),
  boundary geography(MultiPolygon, 4326)
);
--> statement-breakpoint

CREATE TABLE amenities (
  id   serial PRIMARY KEY,
  code text UNIQUE NOT NULL,
  name localized_text NOT NULL,
  icon text
);
--> statement-breakpoint

-- ───────────────────────── Listings ─────────────────────────
CREATE TABLE properties (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id           uuid NOT NULL REFERENCES users(id),
  city_id            int  NOT NULL REFERENCES cities(id),
  listing_type       listing_type   NOT NULL,
  kind               property_kind  NOT NULL,
  status             listing_status NOT NULL DEFAULT 'draft',

  title              localized_text NOT NULL,
  description        localized_text NOT NULL,
  address            localized_text,
  slug               jsonb NOT NULL CHECK (slug ? 'ar' AND slug ? 'en'),
  translation_source translation_source NOT NULL DEFAULT '{"ar":"human","en":"human"}',

  -- LYD has 3 minor units (dirhams), hence scale 3.
  price_amount       numeric(15,3) NOT NULL CHECK (price_amount >= 0),
  currency           char(3) NOT NULL DEFAULT 'LYD',
  area_sqm           numeric(10,2) CHECK (area_sqm > 0),
  bedrooms           smallint CHECK (bedrooms >= 0),
  bathrooms          smallint CHECK (bathrooms >= 0),
  location           geography(Point, 4326) NOT NULL,

  -- PostgreSQL full-text fallback (when ES is unavailable), one vector per language.
  search_ar tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('arabic'::regconfig,  coalesce(title->>'ar', '')), 'A') ||
    setweight(to_tsvector('arabic'::regconfig,  coalesce(description->>'ar', '')), 'B')
  ) STORED,
  search_en tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english'::regconfig, coalesce(title->>'en', '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(description->>'en', '')), 'B')
  ) STORED,

  published_at       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),

  -- A machine-translated listing can't go live until a human approves it.
  CONSTRAINT published_requires_human_review CHECK (
    status <> 'published'
    OR (translation_source->>'ar' = 'human' AND translation_source->>'en' = 'human')
  )
);
--> statement-breakpoint
CREATE TRIGGER properties_updated_at BEFORE UPDATE ON properties FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE INDEX properties_search_ar_idx ON properties USING gin (search_ar);
--> statement-breakpoint
CREATE INDEX properties_search_en_idx ON properties USING gin (search_en);
--> statement-breakpoint
CREATE INDEX properties_location_idx  ON properties USING gist (location);
--> statement-breakpoint
CREATE INDEX properties_filter_idx    ON properties (status, listing_type, city_id, price_amount);
--> statement-breakpoint
CREATE INDEX properties_owner_idx     ON properties (owner_id);
--> statement-breakpoint
CREATE UNIQUE INDEX properties_slug_ar_uq ON properties ((slug->>'ar'));
--> statement-breakpoint
CREATE UNIQUE INDEX properties_slug_en_uq ON properties ((slug->>'en'));
--> statement-breakpoint
CREATE INDEX properties_title_ar_trgm ON properties USING gin ((title->>'ar') gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX properties_title_en_trgm ON properties USING gin ((title->>'en') gin_trgm_ops);
--> statement-breakpoint

CREATE TABLE property_amenities (
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  amenity_id  int  NOT NULL REFERENCES amenities(id),
  PRIMARY KEY (property_id, amenity_id)
);
--> statement-breakpoint

CREATE TABLE property_media (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  storage_key text NOT NULL,
  mime_type   text NOT NULL,
  alt         jsonb,
  sort_order  smallint NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX property_media_property_idx ON property_media (property_id, sort_order);
--> statement-breakpoint

-- ───────────────────────── Bookings & Payments ─────────────────────────
CREATE TABLE bookings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id),
  buyer_id    uuid NOT NULL REFERENCES users(id),
  kind        booking_kind   NOT NULL,
  status      booking_status NOT NULL DEFAULT 'pending_payment',
  during      tstzrange NOT NULL CHECK (NOT isempty(during)),
  locale      app_locale NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  -- The database itself makes double-booking impossible.
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (property_id WITH =, during WITH &&)
    WHERE (status IN ('pending_payment', 'confirmed'))
);
--> statement-breakpoint
CREATE TRIGGER bookings_updated_at BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE INDEX bookings_buyer_idx ON bookings (buyer_id, created_at DESC);
--> statement-breakpoint

CREATE TABLE payments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id      uuid NOT NULL REFERENCES bookings(id),
  amount          numeric(15,3) NOT NULL CHECK (amount > 0),
  currency        char(3) NOT NULL DEFAULT 'LYD',
  status          payment_status NOT NULL DEFAULT 'initiated',
  escrow          escrow_state   NOT NULL DEFAULT 'none',
  provider        text NOT NULL,
  provider_ref    text UNIQUE,
  idempotency_key text UNIQUE NOT NULL,
  -- Immutable receipt snapshot rendered in BOTH languages at capture time.
  receipt         jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TRIGGER payments_updated_at BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint

-- Double-entry ledger for escrow: for each payment, SUM(amount) must net to 0.
CREATE TABLE ledger_entries (
  id          bigserial PRIMARY KEY,
  payment_id  uuid NOT NULL REFERENCES payments(id),
  account     text NOT NULL CHECK (account IN ('buyer', 'escrow', 'agent', 'platform_fee', 'refund')),
  amount      numeric(15,3) NOT NULL CHECK (amount <> 0),
  memo        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX ledger_entries_payment_idx ON ledger_entries (payment_id);
--> statement-breakpoint

-- ───────────────────────── Search sync: transactional outbox ─────────────────────────
CREATE TABLE outbox (
  id           bigserial PRIMARY KEY,
  aggregate    text NOT NULL,
  aggregate_id uuid NOT NULL,
  event        text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
--> statement-breakpoint
CREATE INDEX outbox_pending_idx ON outbox (id) WHERE processed_at IS NULL;
--> statement-breakpoint

-- Every listing change lands in the outbox in the SAME transaction → the ES indexer and the
-- Redis cache invalidator can never miss an update.
CREATE FUNCTION properties_to_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO outbox (aggregate, aggregate_id, event)
  VALUES ('property', COALESCE(NEW.id, OLD.id), CASE WHEN TG_OP = 'DELETE' THEN 'deleted' ELSE 'upserted' END);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER properties_outbox AFTER INSERT OR UPDATE OR DELETE ON properties
  FOR EACH ROW EXECUTE FUNCTION properties_to_outbox();
