-- ============================================================
-- BARBERSHOP BOOKING PLATFORM — MULTI-TENANT SCHEMA
-- PostgreSQL 14+
-- ============================================================
-- Tenancy model: shared database, shared schema, tenant_id on
-- every business table. Every query MUST filter by tenant_id.
--
-- WHAT CHANGED IN THIS REBUILD
--
-- 1. EXTENSIONS MOVED TO THE TOP. `btree_gist` was created at the
--    BOTTOM of this file, AFTER the ALTER TABLE that depends on it.
--    On a fresh database that ALTER fails — and because the old
--    `db:setup` ran psql without ON_ERROR_STOP, it failed SILENTLY.
--    The result: the exclusion constraint that prevents double-booking,
--    described in your own README as "the single most important line in
--    the schema", was never created. Two customers could book the same
--    slot and both would succeed.
--    Run `npm run db:doctor` — it checks for this by name.
--
-- 2. Everything is IF NOT EXISTS / idempotent, so re-running this
--    against an existing database is safe and non-destructive.
--
-- 3. google_place_id and review_cache moved up into the main
--    definitions instead of being bolted on at the end.
-- ============================================================

-- ------------------------------------------------------------
-- EXTENSIONS — must come before anything that uses them
-- ------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "pgcrypto";     -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS btree_gist;     -- uuid = inside a GiST exclusion

-- ------------------------------------------------------------
-- TENANTS (one row per barbershop = one paying customer)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenants (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug                TEXT UNIQUE NOT NULL,          -- URL: /shop/fades-barbers
    shop_name           TEXT NOT NULL,
    logo_url            TEXT,
    hero_image_url      TEXT,
    about_text          TEXT,
    address_line1       TEXT,
    address_line2       TEXT,
    city                TEXT,
    postcode            TEXT,
    phone               TEXT,
    public_email        TEXT,
    timezone            TEXT NOT NULL DEFAULT 'Europe/London',
    brand_colour        TEXT DEFAULT '#111111',
    instagram_url       TEXT,
    google_place_id     TEXT,
    -- staff shared login (owner sets this, all staff use it)
    staff_password_hash TEXT,
    -- billing / lifecycle
    subscription_status TEXT NOT NULL DEFAULT 'trial'
                        CHECK (subscription_status IN ('trial','active','past_due','cancelled')),
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Kept for databases created before google_place_id existed.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS google_place_id TEXT;

-- Public directory listing on the landing page. Defaults TRUE so a new
-- shop appears the moment it registers, with no manual approval step.
-- Set FALSE to hide a shop without deactivating it.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS is_listed BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_tenants_listed ON tenants(is_listed) WHERE is_listed AND is_active;

CREATE INDEX IF NOT EXISTS idx_tenants_slug ON tenants(slug);

-- ------------------------------------------------------------
-- OWNERS (backend login — separate from staff shared password)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS owners (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    email         TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name     TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_owners_tenant ON owners(tenant_id);

-- ------------------------------------------------------------
-- STAFF
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS staff (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    bio           TEXT,
    photo_url     TEXT,
    email         TEXT,
    phone         TEXT,
    display_order INT NOT NULL DEFAULT 0,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,   -- soft delete: keeps booking history
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_tenant ON staff(tenant_id) WHERE is_active;

-- ------------------------------------------------------------
-- SERVICES (the menu — owner editable)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS services (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name             TEXT NOT NULL,
    description      TEXT,
    duration_minutes INT NOT NULL CHECK (duration_minutes > 0),
    price_pence      INT NOT NULL CHECK (price_pence >= 0),  -- integers only, never floats
    display_order    INT NOT NULL DEFAULT 0,
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_services_tenant ON services(tenant_id) WHERE is_active;

-- ------------------------------------------------------------
-- STAFF <-> SERVICES (who can do what)
-- If a staff member has no rows here, they can do everything.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS staff_services (
    staff_id   UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    PRIMARY KEY (staff_id, service_id)
);

-- ------------------------------------------------------------
-- SHOP OPENING HOURS (outer boundary for all bookings)
-- day_of_week: 0 = Sunday ... 6 = Saturday
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS shop_hours (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    open_time   TIME,
    close_time  TIME,
    is_closed   BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (tenant_id, day_of_week),
    CHECK (is_closed OR (open_time IS NOT NULL AND close_time IS NOT NULL AND close_time > open_time))
);

-- ------------------------------------------------------------
-- STAFF AVAILABILITY (per barber, inside shop hours)
-- Multiple rows per day allowed (e.g. split shift / lunch gap)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS staff_availability (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    staff_id    UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time  TIME NOT NULL,
    end_time    TIME NOT NULL,
    CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_availability_staff_day ON staff_availability(staff_id, day_of_week);

-- ------------------------------------------------------------
-- TIME OFF / BLOCKED TIME (holidays, sick days, personal blocks)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS staff_time_off (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    staff_id   UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    starts_at  TIMESTAMPTZ NOT NULL,
    ends_at    TIMESTAMPTZ NOT NULL,
    reason     TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_time_off_staff ON staff_time_off(staff_id, starts_at, ends_at);

-- ------------------------------------------------------------
-- BOOKINGS
-- starts_at/ends_at stored as TIMESTAMPTZ (UTC).
-- ends_at is written by the API from service duration.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bookings (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    staff_id            UUID NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
    service_id          UUID NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
    customer_name       TEXT NOT NULL,
    customer_email      TEXT NOT NULL,
    customer_phone      TEXT,
    notes               TEXT,
    starts_at           TIMESTAMPTZ NOT NULL,
    ends_at             TIMESTAMPTZ NOT NULL,
    -- snapshot so history stays correct if the menu changes later
    service_name_at_booking  TEXT NOT NULL,
    price_pence_at_booking   INT NOT NULL,
    status              TEXT NOT NULL DEFAULT 'confirmed'
                        CHECK (status IN ('confirmed','cancelled','completed','no_show')),
    cancellation_token  UUID NOT NULL DEFAULT gen_random_uuid(),
    source              TEXT NOT NULL DEFAULT 'online'
                        CHECK (source IN ('online','manual')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_bookings_staff_time  ON bookings(staff_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_bookings_tenant_time ON bookings(tenant_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_bookings_token       ON bookings(cancellation_token);

-- DOUBLE-BOOKING PROTECTION AT THE DATABASE LEVEL.
-- This is the single most important line in the schema — do not
-- rely on application checks alone, two simultaneous requests
-- will slip past them.
--
-- Wrapped in a DO block because ALTER TABLE ADD CONSTRAINT has no
-- IF NOT EXISTS, and this file must be safe to re-run.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'no_overlapping_bookings'
    ) THEN
        ALTER TABLE bookings ADD CONSTRAINT no_overlapping_bookings
            EXCLUDE USING gist (
                staff_id WITH =,
                tstzrange(starts_at, ends_at) WITH &&
            ) WHERE (status IN ('confirmed','completed'));
    END IF;
END
$$;

-- ------------------------------------------------------------
-- PORTFOLIO PHOTOS (haircut gallery, filterable by barber)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS portfolio_photos (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    staff_id      UUID REFERENCES staff(id) ON DELETE SET NULL,
    photo_url     TEXT NOT NULL,
    caption       TEXT,
    display_order INT NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_portfolio_tenant ON portfolio_photos(tenant_id);

-- ------------------------------------------------------------
-- FAQ (owner editable)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS faqs (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    question      TEXT NOT NULL,
    answer        TEXT NOT NULL,
    display_order INT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_faqs_tenant ON faqs(tenant_id);

-- ------------------------------------------------------------
-- EMAIL LOG (so you can prove a confirmation was sent)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS email_log (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID REFERENCES tenants(id) ON DELETE SET NULL,
    booking_id  UUID REFERENCES bookings(id) ON DELETE SET NULL,
    to_address  TEXT NOT NULL,
    template    TEXT NOT NULL,
    status      TEXT NOT NULL CHECK (status IN ('sent','failed')),
    error       TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- GOOGLE REVIEW CACHE
-- The Places API bills per call. Reviews change slowly. Cache for a
-- day and serve stale on failure rather than showing an empty block.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS review_cache (
    tenant_id  UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    payload    JSONB NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- CUSTOM REVIEWS (owner-managed, shown in the carousel)
--
-- Deliberately NOT stored in review_cache. That table is a Google
-- Places cache: one JSONB blob per tenant, primary-keyed on tenant_id,
-- overwritten wholesale every 24 hours by getReviews(). Putting
-- owner-written reviews in there would mean the next Google refresh
-- silently deletes everything the owner typed.
--
-- Separate table, separate lifecycle. The public endpoint prefers
-- these and falls back to Google.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS custom_reviews (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    author        TEXT NOT NULL,
    rating        SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    text          TEXT NOT NULL,
    photo_url     TEXT,
    reviewed_on   DATE,                 -- when the customer left it, not when it was typed in
    display_order INT NOT NULL DEFAULT 0,
    is_published  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_custom_reviews_tenant
    ON custom_reviews(tenant_id, display_order, created_at DESC);

-- ------------------------------------------------------------
-- LEADS (barbershops asking to join, from the landing page)
--
-- TEXT, not VARCHAR(n). In Postgres they are the same type under the
-- hood, but a VARCHAR(20) phone column rejects "+44 (0)20 7946 0958"
-- with a hard 500 — and the one thing a leads form must never do is
-- lose a lead. Length is capped in the API where it can return a
-- readable message instead.
--
-- TIMESTAMPTZ, not TIMESTAMP. Everything else in this schema is
-- timezone-aware; a naive column here would be the only one that drifts.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS leads (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_name    TEXT NOT NULL,
    owner_name   TEXT NOT NULL,
    email        TEXT NOT NULL,
    phone        TEXT,
    city         TEXT,
    message      TEXT,
    -- Light CRM so you can work the list without a spreadsheet.
    status       TEXT NOT NULL DEFAULT 'new'
                 CHECK (status IN ('new','contacted','converted','rejected')),
    source       TEXT,        -- e.g. 'landing', for when you add more forms
    ip           TEXT,        -- spam triage only
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_created ON leads(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_status  ON leads(status) WHERE status = 'new';

-- ------------------------------------------------------------
-- PASSWORD RESET TOKENS
--
-- `token_hash`, not `token`. A plaintext reset token in the database is
-- a password: anyone who reads the table — a backup, a log, a SQL
-- injection, a support engineer — can take over any account before the
-- token expires. We store SHA-256 of it and compare hashes. The only
-- copy of the real token is in the email we sent.
--
-- TIMESTAMPTZ, not TIMESTAMP. A naive expiry column is off by an hour
-- for half the year, which on a 1-hour token means it either dies
-- instantly or lives twice as long as intended.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id   UUID NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,          -- single use; set on redemption
    requested_ip TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reset_owner   ON password_reset_tokens(owner_id);
CREATE INDEX IF NOT EXISTS idx_reset_expires ON password_reset_tokens(expires_at);

-- ------------------------------------------------------------
-- updated_at triggers
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- DROP first: CREATE TRIGGER has no OR REPLACE before PG14, and
-- re-running this file must not error.
DROP TRIGGER IF EXISTS trg_tenants_updated  ON tenants;
CREATE TRIGGER trg_tenants_updated  BEFORE UPDATE ON tenants
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

DROP TRIGGER IF EXISTS trg_staff_updated    ON staff;
CREATE TRIGGER trg_staff_updated    BEFORE UPDATE ON staff
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

DROP TRIGGER IF EXISTS trg_bookings_updated ON bookings;
CREATE TRIGGER trg_bookings_updated BEFORE UPDATE ON bookings
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

DROP TRIGGER IF EXISTS trg_custom_reviews_updated ON custom_reviews;
CREATE TRIGGER trg_custom_reviews_updated BEFORE UPDATE ON custom_reviews
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
