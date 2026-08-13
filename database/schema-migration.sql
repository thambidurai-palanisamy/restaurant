-- =============================================================
-- Multi-Restaurant Enhancement Migration
-- Run this against your existing PostgreSQL database
-- =============================================================

-- Add permissions JSONB column to users (if not exists)
ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '[]'::jsonb;

-- Add new restaurant management columns
ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS owner_name     VARCHAR(150),
  ADD COLUMN IF NOT EXISTS mobile_personal VARCHAR(20),
  ADD COLUMN IF NOT EXISTS allowed_pages  JSONB DEFAULT '["dashboard","billing","orders","tables","menu","reports","users","inventory","settings"]'::jsonb;

-- System restaurant has no allowed_pages (super admin uses admin panel only)
UPDATE restaurants
SET allowed_pages = '[]'::jsonb
WHERE id = '00000000-0000-0000-0000-000000000001';

-- =============================================================
-- Local-First Offline Sync Support
-- =============================================================

-- Optimistic locking: version counters
ALTER TABLE orders      ADD COLUMN IF NOT EXISTS version   INTEGER DEFAULT 1;
ALTER TABLE bills       ADD COLUMN IF NOT EXISTS version   INTEGER DEFAULT 1;
ALTER TABLE inventory   ADD COLUMN IF NOT EXISTS version   INTEGER DEFAULT 1;

-- Idempotency: client-generated IDs to detect duplicate offline submissions
ALTER TABLE orders ADD COLUMN IF NOT EXISTS client_id TEXT;
ALTER TABLE bills  ADD COLUMN IF NOT EXISTS client_id TEXT;

-- restaurant_tables: track last update time for delta sync
ALTER TABLE restaurant_tables ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();

-- Sync audit log
CREATE TABLE IF NOT EXISTS sync_log (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id UUID,
    user_id       UUID,
    op_type       TEXT NOT NULL,
    entity_id     TEXT,
    status        TEXT NOT NULL,         -- applied | conflict | already_applied | error
    detail        TEXT,
    created_at    TIMESTAMP DEFAULT NOW()
);

-- =============================================================
-- Performance Indexes
-- =============================================================

-- Subscription expiry checks
CREATE INDEX IF NOT EXISTS idx_restaurants_sub_expires ON restaurants(sub_expires);
CREATE INDEX IF NOT EXISTS idx_restaurants_active      ON restaurants(is_active);

-- Order queries (by restaurant + status + time)
CREATE INDEX IF NOT EXISTS idx_orders_restaurant_status
    ON orders(restaurant_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_updated_at
    ON orders(restaurant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_client_id
    ON orders(client_id) WHERE client_id IS NOT NULL;

-- Bill queries
CREATE INDEX IF NOT EXISTS idx_bills_restaurant_status
    ON bills(restaurant_id, status);
CREATE INDEX IF NOT EXISTS idx_bills_updated_at
    ON bills(restaurant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_bills_client_id
    ON bills(client_id) WHERE client_id IS NOT NULL;

-- Menu items (frequent reads)
CREATE INDEX IF NOT EXISTS idx_menu_items_restaurant
    ON menu_items(restaurant_id, is_available);
CREATE INDEX IF NOT EXISTS idx_menu_items_updated_at
    ON menu_items(restaurant_id, updated_at DESC);

-- Inventory delta sync
CREATE INDEX IF NOT EXISTS idx_inventory_updated_at
    ON inventory(restaurant_id, updated_at DESC);

-- Tables delta sync
CREATE INDEX IF NOT EXISTS idx_tables_updated_at
    ON restaurant_tables(restaurant_id, updated_at DESC);

-- Sync log queries
CREATE INDEX IF NOT EXISTS idx_sync_log_restaurant
    ON sync_log(restaurant_id, created_at DESC);
