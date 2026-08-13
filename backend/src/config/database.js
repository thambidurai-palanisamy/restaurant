'use strict';

const { Pool } = require('pg');
const logger   = require('./logger');

// ── pg-mem fallback (used when real PostgreSQL is unavailable) ────────────────
let memDb   = null;
let memPool = null;

async function tryCreateMemDb() {
    const { newDb } = require('pg-mem');
    const { v4: uuidv4 } = require('uuid');
    const db = newDb();

    // Register uuid_generate_v4() function
    db.public.registerFunction({
        name: 'uuid_generate_v4',
        args: [],
        returns: 'text',
        impure: true,                // must NOT cache — new UUID on every call
        implementation: () => uuidv4(),
    });

    // Register gen_random_uuid()
    db.public.registerFunction({
        name: 'gen_random_uuid',
        args: [],
        returns: 'text',
        impure: true,                // must NOT cache — new UUID on every call
        implementation: () => uuidv4(),
    });

    // Register date(timestamp) → returns ISO date string (e.g. '2026-05-26')
    db.public.registerFunction({
        name: 'date',
        args: ['timestamp'],
        returns: 'text',
        implementation: (ts) => {
            if (!ts) return null;
            const d = new Date(ts);
            return d.toISOString().split('T')[0];
        },
    });

    // Register coalesce as no-op (pg-mem may lack it in some edge cases)
    // Note: pg-mem generally supports COALESCE natively, this is a safety net

    const schema = `
        CREATE TABLE IF NOT EXISTS restaurants (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            name TEXT NOT NULL,
            address TEXT,
            phone TEXT,
            mobile_personal TEXT,
            owner_name TEXT,
            email TEXT UNIQUE,
            logo_url TEXT,
            currency TEXT DEFAULT 'INR',
            timezone TEXT DEFAULT 'Asia/Kolkata',
            tax_id TEXT,
            subscription TEXT DEFAULT 'trial',
            sub_expires TIMESTAMP,
            allowed_pages TEXT DEFAULT '["dashboard","billing","orders","tables","menu","reports","users","inventory","settings"]',
            settings TEXT DEFAULT '{}',
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            restaurant_id TEXT NOT NULL,
            name TEXT NOT NULL,
            email TEXT,
            phone TEXT,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'service',
            pin TEXT,
            permissions TEXT DEFAULT '[]',
            is_active BOOLEAN DEFAULT TRUE,
            last_login TIMESTAMP,
            avatar_url TEXT,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS restaurant_tables (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            restaurant_id TEXT NOT NULL,
            table_number TEXT NOT NULL,
            floor TEXT DEFAULT 'Ground',
            capacity INTEGER DEFAULT 4,
            status TEXT DEFAULT 'available',
            qr_code TEXT,
            created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS menu_categories (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            restaurant_id TEXT NOT NULL,
            name TEXT NOT NULL,
            description TEXT,
            image_url TEXT,
            sort_order INTEGER DEFAULT 0,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS menu_items (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            restaurant_id TEXT NOT NULL,
            category_id TEXT,
            name TEXT NOT NULL,
            description TEXT,
            price NUMERIC(12,2) NOT NULL,
            tax_rate NUMERIC(5,2) DEFAULT 0,
            image_url TEXT,
            barcode TEXT,
            is_available BOOLEAN DEFAULT TRUE,
            is_veg BOOLEAN DEFAULT TRUE,
            sort_order INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS orders (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            restaurant_id TEXT NOT NULL,
            table_id TEXT,
            bill_id TEXT,
            order_number INTEGER DEFAULT 1,
            status TEXT DEFAULT 'pending',
            notes TEXT,
            created_by TEXT,
            served_by TEXT,
            platform TEXT DEFAULT 'website',
            app_version TEXT,
            client_id TEXT,
            version INTEGER DEFAULT 1,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS order_items (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            order_id TEXT NOT NULL,
            menu_item_id TEXT NOT NULL,
            name TEXT NOT NULL,
            price NUMERIC(12,2) NOT NULL,
            tax_rate NUMERIC(5,2) DEFAULT 0,
            quantity INTEGER NOT NULL DEFAULT 1,
            notes TEXT,
            is_served BOOLEAN DEFAULT FALSE,
            kot_sent BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS kot (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            order_id TEXT NOT NULL,
            restaurant_id TEXT NOT NULL,
            kot_number INTEGER DEFAULT 1,
            items TEXT NOT NULL,
            sent_at TIMESTAMP DEFAULT NOW(),
            printed_at TIMESTAMP,
            printed_by TEXT,
            sent_by TEXT
        );
        CREATE TABLE IF NOT EXISTS bills (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            restaurant_id TEXT NOT NULL,
            order_id TEXT,
            bill_number INTEGER DEFAULT 1,
            subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
            discount_amount NUMERIC(12,2) DEFAULT 0,
            discount_pct NUMERIC(5,2) DEFAULT 0,
            tax_amount NUMERIC(12,2) DEFAULT 0,
            total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
            status TEXT DEFAULT 'open',
            notes TEXT,
            created_by TEXT,
            cashier_id TEXT,
            platform TEXT DEFAULT 'website',
            app_version TEXT,
            client_id TEXT,
            version INTEGER DEFAULT 1,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW(),
            paid_at TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS bill_items (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            bill_id TEXT NOT NULL,
            menu_item_id TEXT,
            name TEXT NOT NULL,
            price NUMERIC(12,2) NOT NULL,
            tax_rate NUMERIC(5,2) DEFAULT 0,
            quantity INTEGER NOT NULL DEFAULT 1,
            line_total NUMERIC(12,2) NOT NULL,
            tax_total NUMERIC(12,2) DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS payments (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            bill_id TEXT NOT NULL,
            restaurant_id TEXT NOT NULL,
            method TEXT NOT NULL,
            amount NUMERIC(12,2) NOT NULL,
            reference TEXT,
            processed_by TEXT,
            platform TEXT DEFAULT 'website',
            created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS push_tokens (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            user_id TEXT NOT NULL,
            token TEXT NOT NULL,
            platform TEXT NOT NULL,
            device_id TEXT,
            created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS inventory (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            restaurant_id TEXT NOT NULL,
            menu_item_id TEXT,
            name TEXT NOT NULL,
            description TEXT,
            category TEXT,
            purchase_price NUMERIC(12,2) DEFAULT 0,
            selling_price NUMERIC(12,2) DEFAULT 0,
            tax_rate NUMERIC(5,2) DEFAULT 0,
            quantity NUMERIC(10,2) NOT NULL DEFAULT 0,
            unit TEXT DEFAULT 'pcs',
            expiry_date TEXT,
            batch_number TEXT,
            added_by TEXT,
            notes TEXT,
            version INTEGER DEFAULT 1,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS sync_log (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            restaurant_id TEXT NOT NULL,
            user_id TEXT,
            op_type TEXT NOT NULL,
            entity_id TEXT,
            status TEXT NOT NULL,
            detail TEXT,
            created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS audit_logs (
            id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4()),
            restaurant_id TEXT,
            user_id TEXT,
            action TEXT NOT NULL,
            entity_type TEXT,
            entity_id TEXT,
            old_value TEXT,
            new_value TEXT,
            platform TEXT DEFAULT 'website',
            app_version TEXT,
            ip_address TEXT,
            created_at TIMESTAMP DEFAULT NOW()
        );
    `;

    // Execute schema table by table
    const statements = schema.split(';').map(s => s.trim()).filter(Boolean);
    for (const stmt of statements) {
        try { db.public.query(stmt + ';'); } catch (_) {}
    }

    // Seed demo data — use FIXED UUIDs so tokens survive backend restarts
    const resId   = 'a1b2c3d4-0001-0001-0001-000000000001';
    const adminId = 'a1b2c3d4-0002-0001-0001-000000000001';
    const bcrypt  = require('bcrypt');
    const hash    = bcrypt.hashSync('Admin@123', 10);

    // Seed System restaurant + Super Admin
    const sysResId     = '00000000-0000-0000-0000-000000000001';
    const superAdminId = '00000000-0000-0000-0000-000000000002';
    try {
        const saHash = bcrypt.hashSync('Change@123', 10);
        db.public.query(
            `INSERT INTO restaurants (id, name, email, subscription, is_active, allowed_pages)
             VALUES ('${sysResId}', 'System', 'system@rms.internal', 'enterprise', true, '[]')`
        );
        db.public.query(
            `INSERT INTO users (id, restaurant_id, name, email, password_hash, role, is_active)
             VALUES ('${superAdminId}', '${sysResId}', 'Super Admin', 'superadmin@rms.com', '${saHash}', 'super_admin', true)`
        );
        logger.info('✅ Super admin seeded — superadmin@rms.com / Change@123');
    } catch (e) {
        logger.warn('Super admin seed warning:', e.message);
    }

    try {
        db.public.query(
            `INSERT INTO restaurants (id, name, email, currency, subscription, is_active)
             VALUES ('${resId}', 'Demo Restaurant', 'demo@restaurant.com', 'INR', 'pro', true)`
        );
        db.public.query(
            `INSERT INTO users (id, restaurant_id, name, email, password_hash, role, permissions, is_active)
             VALUES ('${adminId}', '${resId}', 'Admin User', 'admin@demo.com', '${hash}', 'admin', '["dashboard","billing","orders","tables","inventory","menu","reports","users","settings"]', true)`
        );
        // Seed menu categories
        const cat1 = uuidv4(), cat2 = uuidv4(), cat3 = uuidv4();
        db.public.query(`INSERT INTO menu_categories (id, restaurant_id, name, sort_order, is_active) VALUES ('${cat1}', '${resId}', 'Starters', 1, true)`);
        db.public.query(`INSERT INTO menu_categories (id, restaurant_id, name, sort_order, is_active) VALUES ('${cat2}', '${resId}', 'Main Course', 2, true)`);
        db.public.query(`INSERT INTO menu_categories (id, restaurant_id, name, sort_order, is_active) VALUES ('${cat3}', '${resId}', 'Beverages', 3, true)`);
        // Seed menu items
        const menuData = [
            [cat1,'Samosa (2 pcs)','60','5'], [cat1,'Veg Spring Roll','80','5'], [cat1,'Chicken Wings','150','5'],
            [cat2,'Paneer Butter Masala','180','12'], [cat2,'Dal Tadka','120','5'], [cat2,'Chicken Biryani','220','5'],
            [cat2,'Veg Fried Rice','130','5'], [cat2,'Butter Naan','30','5'],
            [cat3,'Mango Lassi','60','12'], [cat3,'Masala Chai','25','5'], [cat3,'Cold Coffee','80','12'],
        ];
        for (const [catId, name, price, tax] of menuData) {
            db.public.query(
                `INSERT INTO menu_items (id, restaurant_id, category_id, name, price, tax_rate, is_available, is_veg)
                 VALUES ('${uuidv4()}', '${resId}', '${catId}', '${name}', ${price}, ${tax}, true, true)`
            );
        }
        // Seed tables
        for (let t = 1; t <= 8; t++) {
            db.public.query(`INSERT INTO restaurant_tables (id, restaurant_id, table_number, capacity, status) VALUES ('${uuidv4()}', '${resId}', 'T${t}', 4, 'available')`);
        }
        logger.info('✅ Demo data seeded — admin@demo.com / Admin@123');
    } catch (e) {
        logger.warn('Seed warning:', e.message);
    }

    // Add cashier user
    try {
        const cashierHash = bcrypt.hashSync('Cashier@123', 10);
        db.public.query(
            `INSERT INTO users (id, restaurant_id, name, email, password_hash, role, permissions, is_active)
             VALUES ('a1b2c3d4-0003-0001-0001-000000000001', '${resId}', 'Cashier One', 'cashier@demo.com', '${cashierHash}', 'cashier', '["dashboard","billing","orders","tables","inventory","reports"]', true)`
        );
    } catch (_) {}

    memDb = db;
    // Create a real pg-compatible pool via pg-mem's adapter (supports $N params)
    const { Pool: PgMemPool } = db.adapters.createPg();
    memPool = new PgMemPool();
    logger.info('🔶 Using pg-mem in-memory database (demo mode)');
    return { db, pool: memPool };
}

// ── Wrapper that normalises pg-mem results to look like pg results ────────────
// Uses the pg-compatible pool so $N parameterized queries work correctly
function wrapMemQuery(pool) {
    return async (text, params) => {
        try {
            const result = await pool.query(text, params);
            const rows = result.rows || [];
            return { rows, rowCount: result.rowCount != null ? result.rowCount : rows.length };
        } catch (err) {
            if (err.message && err.message.includes('unique')) {
                err.code = '23505';
            }
            throw err;
        }
    };
}

// ── Real pg pool (used when PostgreSQL is available) ─────────────────────────
const realPool = new Pool({
    host:     process.env.DB_HOST     || 'localhost',
    port:     parseInt(process.env.DB_PORT, 10) || 5432,
    database: process.env.DB_NAME     || 'rms_db',
    user:     process.env.DB_USER     || 'postgres',
    password: process.env.DB_PASSWORD || '',
    // Pool tuning for scalability
    max:                     parseInt(process.env.DB_POOL_MAX, 10)     || 20,
    min:                     parseInt(process.env.DB_POOL_MIN, 10)     || 2,
    idleTimeoutMillis:       parseInt(process.env.DB_IDLE_TIMEOUT, 10) || 30000,
    connectionTimeoutMillis: parseInt(process.env.DB_CONN_TIMEOUT, 10) || 5000,
    statement_timeout:       parseInt(process.env.DB_STMT_TIMEOUT, 10) || 30000,
});

realPool.on('error', () => {}); // suppress unhandled errors before we know the mode

let _queryFn  = null;
let _pool     = null;
let _useMemDb = false;

module.exports = {
    connect: async () => {
        // Try real PostgreSQL first
        try {
            const client = await realPool.connect();
            client.release();
            _queryFn = (text, params) => realPool.query(text, params);
            _pool    = realPool;
            logger.info('✅ Connected to real PostgreSQL');
            return true;
        } catch (_) {
            // Fall back to pg-mem
            logger.warn('⚠️  PostgreSQL unavailable – starting pg-mem demo mode');
            const { db, pool: pgMemPool } = await tryCreateMemDb();
            _queryFn  = wrapMemQuery(pgMemPool);
            _useMemDb = true;
            // Use the same pg-compatible pool for transactions
            _pool = pgMemPool;
            return true;
        }
    },
    query: (text, params) => {
        if (!_queryFn) throw new Error('Database not connected yet');
        return _queryFn(text, params);
    },
    get pool() { return _pool; },
    get isMemDb() { return _useMemDb; },
};
