# Backend Database Schema: Ticketiki (Neon Postgres)

Skema database ini dirancang untuk **PostgreSQL (Neon)** menggunakan ORM **Drizzle ORM** atau **Prisma**, dengan fokus pada isolasi multi-tenant, integritas transaksi *seat-locking*, fleksibilitas *page builder*, dan *audit trail* panitia.

---

## 1. Entity Relationship Overview

* `users` (1) ── (N) `organizers`
* `organizers` (1) ── (N) `events`
* `events` (1) ── (1) `event_pages`
* `events` (1) ── (N) `domains`
* `events` (1) ── (N) `event_staff` ── (1) `users`
* `events` (1) ── (1) `venue_layouts`
* `events` (1) ── (N) `ticket_tiers` ── (N) `seats`
* `orders` (1) ── (N) `tickets` ── (N) `ticket_scans`

---

## 2. Definisi Tabel SQL (PostgreSQL)

### 2.1. Users, Organizers & Multi-Tenant Domains
```sql
CREATE TYPE global_role AS ENUM ('SUPER_ADMIN', 'ORGANIZER', 'USER');
CREATE TYPE subscription_tier AS ENUM ('STARTER', 'PRO', 'ENTERPRISE');

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    name VARCHAR(150) NOT NULL,
    phone VARCHAR(30),
    global_role global_role NOT NULL DEFAULT 'USER',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE organizers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    subscription_tier subscription_tier NOT NULL DEFAULT 'STARTER',
    commission_rate NUMERIC(5,2) NOT NULL DEFAULT 5.00,
    kyc_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    payout_bank_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE domains (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id UUID NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
    event_id UUID REFERENCES events(id) ON DELETE SET NULL,
    hostname VARCHAR(255) UNIQUE NOT NULL,
    is_custom BOOLEAN NOT NULL DEFAULT FALSE,
    dns_verified BOOLEAN NOT NULL DEFAULT FALSE,
    ssl_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 2.2. Events, Page Builder & Event Staff
```sql
CREATE TYPE seating_mode AS ENUM ('NONE', 'GRID', 'CANVAS', 'HYBRID');
CREATE TYPE event_visibility AS ENUM ('PUBLIC', 'UNLISTED', 'PRIVATE');

CREATE TABLE events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id UUID NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(150) NOT NULL,
    category VARCHAR(80),
    description TEXT,
    venue_name VARCHAR(255),
    city VARCHAR(100),
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    seating_mode seating_mode NOT NULL DEFAULT 'NONE',
    visibility event_visibility NOT NULL DEFAULT 'PUBLIC',
    seat_lock_minutes INT NOT NULL DEFAULT 10,
    refund_policy_json JSONB NOT NULL DEFAULT '{"allowed": false}',
    status VARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT, PUBLISHED, ENDED, CANCELLED
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(organizer_id, slug)
);

CREATE TABLE event_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID UNIQUE NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    blocks_json JSONB NOT NULL DEFAULT '[]',
    theme_config_json JSONB NOT NULL DEFAULT '{}',
    seo_meta_json JSONB NOT NULL DEFAULT '{}',
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE event_staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_name VARCHAR(50) NOT NULL, -- GATE_SCANNER, BOX_OFFICE, OPS_MANAGER
    permissions_json JSONB NOT NULL DEFAULT '[]',
    assigned_gate VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(event_id, user_id)
);
```

### 2.3. Custom Seating Engine & Ticket Tiers
```sql
CREATE TYPE seat_status AS ENUM ('AVAILABLE', 'LOCKED', 'SOLD', 'BLOCKED');

CREATE TABLE venue_layouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID UNIQUE NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    canvas_width INT NOT NULL DEFAULT 1200,
    canvas_height INT NOT NULL DEFAULT 800,
    elements_json JSONB NOT NULL DEFAULT '[]', -- stage, polygons, aisles, labels
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ticket_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    color_hex VARCHAR(7) DEFAULT '#6E1D2B',
    price NUMERIC(12,2) NOT NULL,
    quota INT NOT NULL,
    sold_count INT NOT NULL DEFAULT 0,
    is_seated BOOLEAN NOT NULL DEFAULT FALSE,
    sale_start_at TIMESTAMPTZ,
    sale_end_at TIMESTAMPTZ
);

CREATE TABLE seats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    tier_id UUID NOT NULL REFERENCES ticket_tiers(id) ON DELETE CASCADE,
    zone_name VARCHAR(100),
    row_label VARCHAR(20),
    seat_number VARCHAR(20),
    pos_x NUMERIC(8,2) NOT NULL,
    pos_y NUMERIC(8,2) NOT NULL,
    status seat_status NOT NULL DEFAULT 'AVAILABLE',
    locked_until TIMESTAMPTZ,
    locked_by_session VARCHAR(120)
);
```

### 2.4. Orders, Tickets, Promo, Waitlist & Refund
```sql
CREATE TABLE promo_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    discount_type VARCHAR(20) NOT NULL, -- PERCENTAGE, FIXED
    discount_value NUMERIC(12,2) NOT NULL,
    max_uses INT,
    used_count INT NOT NULL DEFAULT 0,
    valid_until TIMESTAMPTZ,
    UNIQUE(event_id, code)
);

CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    event_id UUID NOT NULL REFERENCES events(id),
    promo_code_id UUID REFERENCES promo_codes(id),
    subtotal NUMERIC(12,2) NOT NULL,
    discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
    platform_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(12,2) NOT NULL,
    payment_status VARCHAR(30) NOT NULL DEFAULT 'PENDING', -- PENDING, PAID, EXPIRED, REFUNDED
    payment_ref VARCHAR(150),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    event_id UUID NOT NULL REFERENCES events(id),
    tier_id UUID NOT NULL REFERENCES ticket_tiers(id),
    seat_id UUID REFERENCES seats(id),
    attendee_name VARCHAR(150) NOT NULL,
    attendee_email VARCHAR(255) NOT NULL,
    custom_answers_json JSONB,
    qr_token_hash TEXT UNIQUE NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'VALID', -- VALID, CHECKED_IN, REFUNDED, CANCELLED
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE waitlists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    tier_id UUID NOT NULL REFERENCES ticket_tiers(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(30),
    status VARCHAR(30) NOT NULL DEFAULT 'WAITING', -- WAITING, NOTIFIED, CONVERTED, EXPIRED
    notified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE refund_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id),
    ticket_id UUID NOT NULL REFERENCES tickets(id),
    reason TEXT,
    amount NUMERIC(12,2) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING', -- PENDING, APPROVED, REJECTED, PROCESSED
    reviewed_by_staff_id UUID REFERENCES event_staff(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 2.5. Ticket Scans & Immutable Audit Trail
```sql
CREATE TABLE ticket_scans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES tickets(id),
    event_id UUID NOT NULL REFERENCES events(id),
    scanned_by_staff_id UUID NOT NULL REFERENCES event_staff(id),
    scan_type VARCHAR(10) NOT NULL DEFAULT 'IN', -- IN, OUT
    gate_name VARCHAR(100),
    result VARCHAR(30) NOT NULL, -- SUCCESS, DUPLICATE, INVALID, REFUNDED
    device_info TEXT,
    scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id UUID NOT NULL REFERENCES organizers(id),
    event_id UUID REFERENCES events(id),
    actor_id UUID NOT NULL REFERENCES users(id),
    action VARCHAR(100) NOT NULL, -- e.g. TICKET_CHECK_IN, STAFF_CREATED, REFUND_APPROVED
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID NOT NULL,
    metadata_json JSONB,
    ip_address INET,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 3. Indexing Strategy (Performa Kritis)

* `CREATE INDEX idx_seats_event_status ON seats(event_id, status);` — mempercepat render peta kursi & query *seat-locking*.
* `CREATE INDEX idx_seats_locked_until ON seats(locked_until) WHERE status = 'LOCKED';` — mempercepat *cron job* pelepas kursi kadaluarsa.
* `CREATE INDEX idx_events_search ON events USING GIN (to_tsvector('indonesian', title || ' ' || coalesce(city, '') || ' ' || coalesce(venue_name, '')));` — mempercepat pencarian event.
* `CREATE INDEX idx_ticket_scans_event_time ON ticket_scans(event_id, scanned_at DESC);` — mempercepat laporan *real-time* check-in panitia.