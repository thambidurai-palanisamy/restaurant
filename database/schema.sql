-- =============================================================
-- Restaurant Management System - Full Database Schema
-- Multi-restaurant, multi-platform (Website / Android / iOS)
-- =============================================================

-- ==================== EXTENSIONS ====================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==================== ENUMS ====================
CREATE TYPE user_role AS ENUM ('super_admin', 'admin', 'manager', 'cashier', 'service');
CREATE TYPE platform_type AS ENUM ('website', 'android', 'ios');
CREATE TYPE order_status AS ENUM ('pending', 'in_progress', 'ready', 'served', 'cancelled');
CREATE TYPE bill_status AS ENUM ('open', 'paid', 'refunded', 'cancelled');
CREATE TYPE payment_method AS ENUM ('cash', 'card', 'upi', 'wallet', 'split');
CREATE TYPE table_status AS ENUM ('available', 'occupied', 'reserved', 'cleaning');
CREATE TYPE subscription_plan AS ENUM ('trial', 'basic', 'pro', 'enterprise');

-- ==================== RESTAURANTS ====================
CREATE TABLE restaurants (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name          VARCHAR(200) NOT NULL,
    address       TEXT,
    phone         VARCHAR(20),
    email         VARCHAR(150) UNIQUE,
    logo_url      TEXT,
    currency      VARCHAR(10) DEFAULT 'INR',
    timezone      VARCHAR(50) DEFAULT 'Asia/Kolkata',
    tax_id        VARCHAR(50),
    subscription  subscription_plan DEFAULT 'trial',
    sub_expires   TIMESTAMP,
    settings      JSONB DEFAULT '{}',          -- theme, receipt footer, etc.
    is_active     BOOLEAN DEFAULT TRUE,
    created_at    TIMESTAMP DEFAULT NOW(),
    updated_at    TIMESTAMP DEFAULT NOW()
);

-- ==================== USERS ====================
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id   UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name            VARCHAR(120) NOT NULL,
    email           VARCHAR(150),
    phone           VARCHAR(20),
    password_hash   TEXT NOT NULL,
    role            user_role NOT NULL DEFAULT 'service',
    pin             VARCHAR(6),               -- quick 6-digit PIN login on mobile
    is_active       BOOLEAN DEFAULT TRUE,
    last_login      TIMESTAMP,
    avatar_url      TEXT,
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW(),
    UNIQUE (restaurant_id, email),
    UNIQUE (restaurant_id, phone)
);

-- Super admin has no restaurant_id (NULL); add partial unique constraint
CREATE UNIQUE INDEX users_super_admin_email_idx ON users(email) WHERE role = 'super_admin';

-- ==================== PUSH TOKENS ====================
CREATE TABLE push_tokens (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token         TEXT NOT NULL,
    platform      platform_type NOT NULL,
    device_id     VARCHAR(200),
    created_at    TIMESTAMP DEFAULT NOW(),
    UNIQUE (user_id, device_id)
);

-- ==================== RESTAURANT TABLES ====================
CREATE TABLE restaurant_tables (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id   UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    table_number    VARCHAR(20) NOT NULL,
    floor           VARCHAR(50) DEFAULT 'Ground',
    capacity        INTEGER DEFAULT 4,
    status          table_status DEFAULT 'available',
    qr_code         TEXT,
    created_at      TIMESTAMP DEFAULT NOW(),
    UNIQUE (restaurant_id, table_number)
);

-- ==================== MENU CATEGORIES ====================
CREATE TABLE menu_categories (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id   UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name            VARCHAR(100) NOT NULL,
    description     TEXT,
    image_url       TEXT,
    sort_order      INTEGER DEFAULT 0,
    is_active       BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW(),
    UNIQUE (restaurant_id, name)
);

-- ==================== MENU ITEMS ====================
CREATE TABLE menu_items (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id   UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    category_id     UUID REFERENCES menu_categories(id) ON DELETE SET NULL,
    name            VARCHAR(200) NOT NULL,
    description     TEXT,
    price           NUMERIC(12,2) NOT NULL,
    tax_rate        NUMERIC(5,2) DEFAULT 0,    -- percentage e.g. 5.00
    image_url       TEXT,
    barcode         VARCHAR(50),
    is_available    BOOLEAN DEFAULT TRUE,
    is_veg          BOOLEAN DEFAULT TRUE,
    sort_order      INTEGER DEFAULT 0,
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW(),
    UNIQUE (restaurant_id, name)
);

-- ==================== ORDERS ====================
CREATE TABLE orders (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id   UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    table_id        UUID REFERENCES restaurant_tables(id) ON DELETE SET NULL,
    bill_id         UUID,                        -- linked after billing
    order_number    SERIAL,
    status          order_status DEFAULT 'pending',
    notes           TEXT,
    created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    served_by       UUID REFERENCES users(id) ON DELETE SET NULL,
    platform        platform_type DEFAULT 'website',
    app_version     VARCHAR(20),
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);

-- ==================== ORDER ITEMS ====================
CREATE TABLE order_items (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id    UUID NOT NULL REFERENCES menu_items(id),
    name            VARCHAR(200) NOT NULL,       -- snapshot at time of order
    price           NUMERIC(12,2) NOT NULL,
    tax_rate        NUMERIC(5,2) DEFAULT 0,
    quantity        INTEGER NOT NULL DEFAULT 1,
    notes           TEXT,
    is_served       BOOLEAN DEFAULT FALSE,
    kot_sent        BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMP DEFAULT NOW()
);

-- ==================== KOT (Kitchen Order Tickets) ====================
CREATE TABLE kot (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    restaurant_id   UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    kot_number      SERIAL,
    items           JSONB NOT NULL,              -- snapshot of items in this KOT
    sent_at         TIMESTAMP DEFAULT NOW(),
    printed_at      TIMESTAMP,
    printed_by      UUID REFERENCES users(id) ON DELETE SET NULL
);

-- ==================== BILLS ====================
CREATE TABLE bills (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id   UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    order_id        UUID REFERENCES orders(id) ON DELETE SET NULL,
    bill_number     SERIAL,
    subtotal        NUMERIC(12,2) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(12,2) DEFAULT 0,
    discount_pct    NUMERIC(5,2) DEFAULT 0,
    tax_amount      NUMERIC(12,2) DEFAULT 0,
    total_amount    NUMERIC(12,2) NOT NULL DEFAULT 0,
    status          bill_status DEFAULT 'open',
    notes           TEXT,
    created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    cashier_id      UUID REFERENCES users(id) ON DELETE SET NULL,
    platform        platform_type DEFAULT 'website',
    app_version     VARCHAR(20),
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW(),
    paid_at         TIMESTAMP
);

-- ==================== BILL ITEMS ====================
CREATE TABLE bill_items (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bill_id         UUID NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
    menu_item_id    UUID REFERENCES menu_items(id) ON DELETE SET NULL,
    name            VARCHAR(200) NOT NULL,
    price           NUMERIC(12,2) NOT NULL,
    tax_rate        NUMERIC(5,2) DEFAULT 0,
    quantity        INTEGER NOT NULL DEFAULT 1,
    line_total      NUMERIC(12,2) NOT NULL,
    tax_total       NUMERIC(12,2) DEFAULT 0
);

-- ==================== PAYMENTS ====================
CREATE TABLE payments (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bill_id         UUID NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
    restaurant_id   UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    method          payment_method NOT NULL,
    amount          NUMERIC(12,2) NOT NULL,
    reference       VARCHAR(200),               -- transaction ID for card/UPI
    processed_by    UUID REFERENCES users(id) ON DELETE SET NULL,
    platform        platform_type DEFAULT 'website',
    created_at      TIMESTAMP DEFAULT NOW()
);

-- ==================== AUDIT LOGS ====================
CREATE TABLE audit_logs (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id   UUID REFERENCES restaurants(id) ON DELETE CASCADE,
    user_id         UUID REFERENCES users(id) ON DELETE SET NULL,
    action          VARCHAR(200) NOT NULL,
    entity_type     VARCHAR(100),
    entity_id       UUID,
    old_value       JSONB,
    new_value       JSONB,
    platform        platform_type DEFAULT 'website',
    app_version     VARCHAR(20),
    ip_address      INET,
    created_at      TIMESTAMP DEFAULT NOW()
);

-- ==================== INDEXES ====================
CREATE INDEX idx_users_restaurant ON users(restaurant_id);
CREATE INDEX idx_orders_restaurant ON orders(restaurant_id);
CREATE INDEX idx_orders_table ON orders(table_id);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_created ON orders(created_at);
CREATE INDEX idx_bills_restaurant ON bills(restaurant_id);
CREATE INDEX idx_bills_status ON bills(status);
CREATE INDEX idx_bills_created ON bills(created_at);
CREATE INDEX idx_payments_bill ON payments(bill_id);
CREATE INDEX idx_payments_restaurant ON payments(restaurant_id);
CREATE INDEX idx_menu_items_restaurant ON menu_items(restaurant_id);
CREATE INDEX idx_menu_items_category ON menu_items(category_id);
CREATE INDEX idx_audit_logs_restaurant ON audit_logs(restaurant_id);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at);

-- ==================== TRIGGERS ====================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_restaurants_updated BEFORE UPDATE ON restaurants
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_menu_categories_updated BEFORE UPDATE ON menu_categories
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_menu_items_updated BEFORE UPDATE ON menu_items
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_orders_updated BEFORE UPDATE ON orders
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_bills_updated BEFORE UPDATE ON bills
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ==================== SEED: Super Admin ====================
-- Passwords must be hashed by application on first run
-- Default super-admin: email=superadmin@rms.com  pass=Change@123
INSERT INTO restaurants (id, name, email, subscription)
VALUES ('00000000-0000-0000-0000-000000000001', 'System', 'system@rms.internal', 'enterprise');

INSERT INTO users (restaurant_id, name, email, password_hash, role)
VALUES (
    '00000000-0000-0000-0000-000000000001',
    'Super Admin',
    'superadmin@rms.com',
    -- bcrypt hash of 'Change@123' (cost 12)
    '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewkKh.4P2/OM5dC2',
    'super_admin'
);
