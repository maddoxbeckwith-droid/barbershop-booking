-- ============================================================
-- BARBERSHOP BOOKING PLATFORM — MULTI-TENANT SCHEMA
-- PostgreSQL 14+
-- ============================================================
-- Tenancy model: shared database, shared schema, tenant_id on
-- every business table. Every query MUST filter by tenant_id.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------
-- TENANTS (one row per barbershop = one paying customer)
-- ------------------------------------------------------------
CREATE TABLE tenants (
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
    -- staff shared login (owner sets this, all staff use it)
    staff_password_hash TEXT,
    -- billing / lifecycle
    subscription_status TEXT NOT NULL DEFAULT 'trial'
                        CHECK (subscription_status IN ('trial','active','past_due','cancelled')),
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_tenants_slug ON tenants(slug);

-- ------------------------------------------------------------
-- OWNERS (backend login — separate from staff shared password)
-- ------------------------------------------------------------
CREATE TABLE owners (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    email         TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name     TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_owners_tenant ON owners(tenant_id);

-- ------------------------------------------------------------
-- STAFF
-- ------------------------------------------------------------
CREATE TABLE staff (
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

CREATE INDEX idx_staff_tenant ON staff(tenant_id) WHERE is_active;

-- ------------------------------------------------------------
-- SERVICES (the menu — owner editable)
-- ------------------------------------------------------------
CREATE TABLE services (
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

CREATE INDEX idx_services_tenant ON services(tenant_id) WHERE is_active;

-- ------------------------------------------------------------
-- STAFF <-> SERVICES (who can do what)
-- If a staff member has no rows here, they can do everything.
-- ------------------------------------------------------------
CREATE TABLE staff_services (
    staff_id   UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    PRIMARY KEY (staff_id, service_id)
);

-- ------------------------------------------------------------
-- SHOP OPENING HOURS (outer boundary for all bookings)
-- day_of_week: 0 = Sunday ... 6 = Saturday
-- ------------------------------------------------------------
CREATE TABLE shop_hours (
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
CREATE TABLE staff_availability (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    staff_id    UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time  TIME NOT NULL,
    end_time    TIME NOT NULL,
    CHECK (end_time > start_time)
);

CREATE INDEX idx_availability_staff_day ON staff_availability(staff_id, day_of_week);

-- ------------------------------------------------------------
-- TIME OFF / BLOCKED TIME (holidays, sick days, personal blocks)
-- ------------------------------------------------------------
CREATE TABLE staff_time_off (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    staff_id   UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    starts_at  TIMESTAMPTZ NOT NULL,
    ends_at    TIMESTAMPTZ NOT NULL,
    reason     TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ends_at > starts_at)
);

CREATE INDEX idx_time_off_staff ON staff_time_off(staff_id, starts_at, ends_at);

-- ------------------------------------------------------------
-- BOOKINGS
-- starts_at/ends_at stored as TIMESTAMPTZ (UTC).
-- ends_at is written by the API from service duration.
-- ------------------------------------------------------------
CREATE TABLE bookings (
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

CREATE INDEX idx_bookings_staff_time ON bookings(staff_id, starts_at);
CREATE INDEX idx_bookings_tenant_time ON bookings(tenant_id, starts_at);
CREATE INDEX idx_bookings_token ON bookings(cancellation_token);

-- DOUBLE-BOOKING PROTECTION AT THE DATABASE LEVEL.
-- This is the single most important line in the schema — do not
-- rely on application checks alone, two simultaneous requests
-- will slip past them.
ALTER TABLE bookings ADD CONSTRAINT no_overlapping_bookings
    EXCLUDE USING gist (
        staff_id WITH =,
        tstzrange(starts_at, ends_at) WITH &&
    ) WHERE (status IN ('confirmed','completed'));
-- requires: CREATE EXTENSION btree_gist;

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ------------------------------------------------------------
-- PORTFOLIO PHOTOS (haircut gallery, filterable by barber)
-- ------------------------------------------------------------
CREATE TABLE portfolio_photos (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    staff_id      UUID REFERENCES staff(id) ON DELETE SET NULL,
    photo_url     TEXT NOT NULL,
    caption       TEXT,
    display_order INT NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_portfolio_tenant ON portfolio_photos(tenant_id);

-- ------------------------------------------------------------
-- FAQ (owner editable)
-- ------------------------------------------------------------
CREATE TABLE faqs (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    question      TEXT NOT NULL,
    answer        TEXT NOT NULL,
    display_order INT NOT NULL DEFAULT 0
);

CREATE INDEX idx_faqs_tenant ON faqs(tenant_id);

-- ------------------------------------------------------------
-- EMAIL LOG (so you can prove a confirmation was sent)
-- ------------------------------------------------------------
CREATE TABLE email_log (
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
-- updated_at triggers
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_tenants_updated  BEFORE UPDATE ON tenants
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_staff_updated    BEFORE UPDATE ON staff
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_bookings_updated BEFORE UPDATE ON bookings
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ------------------------------------------------------------
-- GOOGLE REVIEW CACHE
-- The Places API bills per call. Reviews change slowly. Cache for a
-- day and serve stale on failure rather than showing an empty block.
-- ------------------------------------------------------------
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS google_place_id TEXT;

CREATE TABLE IF NOT EXISTS review_cache (
    tenant_id  UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    payload    JSONB NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
