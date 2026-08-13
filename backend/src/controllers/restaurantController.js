'use strict';

const bcrypt = require('bcrypt');
const db     = require('../config/database');

const SALT_ROUNDS        = 12;
const SYSTEM_RESTAURANT  = '00000000-0000-0000-0000-000000000001';
const ALL_PAGES          = ['dashboard','billing','orders','tables','menu','reports','users','inventory','settings'];

// ── Helpers ───────────────────────────────────────────────────────────────────
const sanitizePages = (pages) => {
    const arr = Array.isArray(pages) ? pages
        : (typeof pages === 'string' ? (() => { try { return JSON.parse(pages); } catch { return ALL_PAGES; } })() : ALL_PAGES);
    return arr.filter(p => ALL_PAGES.includes(p));
};

// ── List Restaurants ──────────────────────────────────────────────────────────
exports.list = async (req, res, next) => {
    try {
        if (req.user.role === 'super_admin') {
            // Avoid correlated subqueries — pg-mem doesn't support outer alias refs
            const r = await db.query(
                `SELECT * FROM restaurants WHERE id <> $1 ORDER BY created_at DESC`,
                [SYSTEM_RESTAURANT]
            );

            // Enrich each row with user_count and admin_email via separate queries
            const rows = await Promise.all(r.rows.map(async (rest) => {
                const [ucRes, aeRes] = await Promise.all([
                    db.query(
                        `SELECT COUNT(*) AS c FROM users
                         WHERE restaurant_id = $1 AND role <> 'super_admin'`,
                        [rest.id]
                    ),
                    db.query(
                        `SELECT email FROM users
                         WHERE restaurant_id = $1 AND role = 'admin'
                         LIMIT 1`,
                        [rest.id]
                    ),
                ]);
                return {
                    ...rest,
                    user_count: parseInt(ucRes.rows[0]?.c || 0),
                    admin_email: aeRes.rows[0]?.email || null,
                };
            }));

            return res.json(rows);
        }
        const r = await db.query(
            `SELECT id, name, owner_name, address, phone, mobile_personal, email, logo_url,
                    currency, timezone, subscription, sub_expires, settings, allowed_pages, is_active
             FROM restaurants WHERE id = $1`,
            [req.user.restaurant_id]
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

// ── Get Single Restaurant ─────────────────────────────────────────────────────
exports.get = async (req, res, next) => {
    try {
        if (req.user.role !== 'super_admin' && req.params.id !== req.user.restaurant_id) {
            return res.status(403).json({ error: 'Access denied' });
        }
        const r = await db.query(`SELECT * FROM restaurants WHERE id = $1`, [req.params.id]);
        if (!r.rows.length) return res.status(404).json({ error: 'Restaurant not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

// ── Create Restaurant (super admin only) ──────────────────────────────────────
exports.create = async (req, res, next) => {
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');

        const {
            name, owner_name, address, phone, mobile_personal, email,
            currency, timezone, sub_expires, allowed_pages,
            admin_name, admin_password,
        } = req.body;

        if (!name || !email) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Restaurant name and email are required' });
        }

        const pages    = sanitizePages(allowed_pages);
        const logo_url = req.file ? `/uploads/logos/${req.file.filename}` : null;

        const rResult = await client.query(
            `INSERT INTO restaurants
                (name, owner_name, address, phone, mobile_personal, email, logo_url,
                 currency, timezone, sub_expires, allowed_pages)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
             RETURNING *`,
            [
                name, owner_name || null, address || null, phone || null, mobile_personal || null,
                email, logo_url,
                currency || 'INR', timezone || 'Asia/Kolkata',
                sub_expires || null,
                JSON.stringify(pages),
            ]
        );

        const restaurant = rResult.rows[0];

        // Create admin user for this restaurant
        const password = (admin_password && admin_password.length >= 8) ? admin_password : 'Change@123';
        const hash     = await bcrypt.hash(password, SALT_ROUNDS);
        const uname    = admin_name || owner_name || name;

        const uResult = await client.query(
            `INSERT INTO users (restaurant_id, name, email, phone, password_hash, role, permissions)
             VALUES ($1,$2,$3,$4,$5,'admin',$6)
             RETURNING id, name, email, role`,
            [restaurant.id, uname, email, phone || null, hash, JSON.stringify(pages)]
        );

        await client.query('COMMIT');
        res.status(201).json({
            restaurant,
            admin_user:     uResult.rows[0],
            admin_password: password,
        });
    } catch (err) {
        await client.query('ROLLBACK');
        if (err.code === '23505') return res.status(409).json({ error: 'Email already registered' });
        next(err);
    } finally {
        client.release();
    }
};

// ── Update Restaurant ─────────────────────────────────────────────────────────
exports.update = async (req, res, next) => {
    try {
        if (req.user.role !== 'super_admin' && req.params.id !== req.user.restaurant_id) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const {
            name, owner_name, address, phone, mobile_personal, email,
            currency, timezone, is_active, sub_expires, allowed_pages,
        } = req.body;

        const logo_url = req.file ? `/uploads/logos/${req.file.filename}` : null;
        const pages    = allowed_pages ? sanitizePages(allowed_pages) : null;

        const r = await db.query(
            `UPDATE restaurants SET
                name            = COALESCE($1,  name),
                owner_name      = COALESCE($2,  owner_name),
                address         = COALESCE($3,  address),
                phone           = COALESCE($4,  phone),
                mobile_personal = COALESCE($5,  mobile_personal),
                email           = COALESCE($6,  email),
                logo_url        = COALESCE($7,  logo_url),
                currency        = COALESCE($8,  currency),
                timezone        = COALESCE($9,  timezone),
                is_active       = COALESCE($10, is_active),
                sub_expires     = COALESCE($11, sub_expires),
                allowed_pages   = COALESCE($12, allowed_pages)
             WHERE id = $13
             RETURNING *`,
            [
                name || null, owner_name || null, address || null, phone || null,
                mobile_personal || null, email || null, logo_url,
                currency || null, timezone || null,
                is_active !== undefined && is_active !== null ? is_active : null,
                sub_expires || null,
                pages ? JSON.stringify(pages) : null,
                req.params.id,
            ]
        );

        if (!r.rows.length) return res.status(404).json({ error: 'Restaurant not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

// ── Deactivate Restaurant ─────────────────────────────────────────────────────
exports.remove = async (req, res, next) => {
    try {
        if (req.params.id === SYSTEM_RESTAURANT) {
            return res.status(403).json({ error: 'Cannot deactivate system restaurant' });
        }
        await db.query(`UPDATE restaurants SET is_active = FALSE WHERE id = $1`, [req.params.id]);
        res.json({ message: 'Restaurant deactivated' });
    } catch (err) { next(err); }
};

// ── Hard Delete Restaurant ────────────────────────────────────────────────────
exports.hardDelete = async (req, res, next) => {
    try {
        if (req.params.id === SYSTEM_RESTAURANT) {
            return res.status(403).json({ error: 'Cannot delete system restaurant' });
        }
        await db.query(`DELETE FROM restaurants WHERE id = $1`, [req.params.id]);
        res.json({ message: 'Restaurant permanently deleted' });
    } catch (err) { next(err); }
};

// ── Renew Subscription ────────────────────────────────────────────────────────
exports.renewSubscription = async (req, res, next) => {
    try {
        const { sub_expires, subscription } = req.body;
        if (!sub_expires) return res.status(400).json({ error: 'sub_expires date is required' });

        const r = await db.query(
            `UPDATE restaurants
             SET sub_expires  = $1,
                 subscription = COALESCE($2, subscription),
                 is_active    = TRUE
             WHERE id = $3
             RETURNING *`,
            [sub_expires, subscription || null, req.params.id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Restaurant not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

// ── Reset Admin Password ──────────────────────────────────────────────────────
exports.resetAdminPassword = async (req, res, next) => {
    try {
        const { new_password } = req.body;
        if (!new_password || new_password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }
        const hash = await bcrypt.hash(new_password, SALT_ROUNDS);
        const r = await db.query(
            `UPDATE users SET password_hash = $1
             WHERE restaurant_id = $2 AND role = 'admin'
             RETURNING id, name, email`,
            [hash, req.params.id]
        );
        if (!r.rows.length) {
            return res.status(404).json({ error: 'No admin user found for this restaurant' });
        }
        res.json({ message: 'Admin password reset successfully', user: r.rows[0] });
    } catch (err) { next(err); }
};

// ── Settings ──────────────────────────────────────────────────────────────────
exports.getSettings = async (req, res, next) => {
    try {
        const id = req.user.role === 'super_admin' ? req.params.id : req.user.restaurant_id;
        const r  = await db.query(`SELECT settings FROM restaurants WHERE id = $1`, [id]);
        let settings = r.rows[0]?.settings || '{}';
        if (typeof settings === 'string') { try { settings = JSON.parse(settings); } catch { settings = {}; } }
        res.json(settings);
    } catch (err) { next(err); }
};

exports.updateSettings = async (req, res, next) => {
    try {
        const id = req.user.role === 'super_admin' ? req.params.id : req.user.restaurant_id;
        const r  = await db.query(
            `UPDATE restaurants SET settings = settings || $1::jsonb WHERE id = $2 RETURNING settings`,
            [JSON.stringify(req.body), id]
        );
        res.json(r.rows[0].settings);
    } catch (err) { next(err); }
};
