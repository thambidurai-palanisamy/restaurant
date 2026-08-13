'use strict';

const bcrypt = require('bcrypt');
const jwt    = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const db     = require('../config/database');
const logger = require('../config/logger');

const SALT_ROUNDS = 12;

// ── Helper ────────────────────────────────────────────────────────────────────
const issueToken = (userId) =>
    jwt.sign({ userId }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '24h',
    });

const issueRefresh = (userId) =>
    jwt.sign({ userId, type: 'refresh' }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    });

// ── Controllers ───────────────────────────────────────────────────────────────
exports.login = async (req, res, next) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { email, phone, password } = req.body;
        if (!email && !phone) {
            return res.status(400).json({ error: 'Email or phone required' });
        }

        // Use separate queries (pg-mem compat: OR with params can fail)
        let result = { rows: [] };
        if (email) {
            result = await db.query(
                `SELECT u.*, r.name AS restaurant_name, r.is_active AS restaurant_active,
                        r.allowed_pages AS restaurant_allowed_pages
                 FROM   users u
                 JOIN   restaurants r ON r.id = u.restaurant_id
                 WHERE  u.email = $1 AND u.is_active = TRUE`,
                [email]
            );
        }
        if (result.rows.length === 0 && phone) {
            result = await db.query(
                `SELECT u.*, r.name AS restaurant_name, r.is_active AS restaurant_active,
                        r.allowed_pages AS restaurant_allowed_pages
                 FROM   users u
                 JOIN   restaurants r ON r.id = u.restaurant_id
                 WHERE  u.phone = $1 AND u.is_active = TRUE`,
                [phone]
            );
        }

        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const user = result.rows[0];
        const match = await bcrypt.compare(password, user.password_hash);
        if (!match) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        if (!user.restaurant_active && user.role !== 'super_admin') {
            return res.status(403).json({ error: 'Restaurant account inactive' });
        }

        await db.query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]);

        const token   = issueToken(user.id);
        const refresh = issueRefresh(user.id);

        const parseJSON = (val, fallback) => { try { return JSON.parse(val || JSON.stringify(fallback)); } catch { return fallback; } };

        res.json({
            token,
            refresh_token: refresh,
            user: {
                id:              user.id,
                name:            user.name,
                email:           user.email,
                role:            user.role,
                restaurant_id:   user.restaurant_id,
                restaurant_name: user.restaurant_name,
                permissions:     parseJSON(user.permissions, []),
                allowed_pages:   parseJSON(user.restaurant_allowed_pages, null),
            }
        });
    } catch (err) { next(err); }
};

exports.pinLogin = async (req, res, next) => {
    try {
        const { restaurant_id, phone, pin } = req.body;
        const result = await db.query(
            `SELECT * FROM users
             WHERE restaurant_id = $1 AND phone = $2 AND pin = $3 AND is_active = TRUE`,
            [restaurant_id, phone, pin]
        );
        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid PIN credentials' });
        }
        const user  = result.rows[0];
        const token = issueToken(user.id);
        res.json({ token, user: { id: user.id, name: user.name, role: user.role, restaurant_id } });
    } catch (err) { next(err); }
};

exports.refresh = async (req, res, next) => {
    try {
        const { refresh_token } = req.body;
        if (!refresh_token) return res.status(400).json({ error: 'Refresh token required' });

        const decoded = jwt.verify(refresh_token, process.env.JWT_SECRET);
        if (decoded.type !== 'refresh') return res.status(401).json({ error: 'Invalid token type' });

        const token = issueToken(decoded.userId);
        res.json({ token });
    } catch (err) {
        if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
            return res.status(401).json({ error: 'Invalid or expired refresh token' });
        }
        next(err);
    }
};

exports.me = async (req, res) => {
    const { password_hash, pin, ...safeUser } = req.user; // eslint-disable-line
    res.json(req.user);
};

exports.logout = async (_req, res) => {
    // Stateless JWT – client discards the token.
    // For production, maintain a token blocklist in Redis.
    res.json({ message: 'Logged out successfully' });
};

exports.changePassword = async (req, res, next) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { old_password, new_password } = req.body;
        const result = await db.query(
            'SELECT password_hash FROM users WHERE id = $1', [req.user.id]
        );
        const match = await bcrypt.compare(old_password, result.rows[0].password_hash);
        if (!match) return res.status(400).json({ error: 'Current password is incorrect' });

        const hash = await bcrypt.hash(new_password, SALT_ROUNDS);
        await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id]);
        res.json({ message: 'Password updated' });
    } catch (err) { next(err); }
};

// ── User management (called from /users routes) ───────────────────────────────
exports.listUsers = async (req, res, next) => {
    try {
        const restaurantId = req.user.role === 'super_admin'
            ? req.query.restaurant_id
            : req.user.restaurant_id;

        const result = await db.query(
            `SELECT id, name, email, phone, role, is_active, last_login, created_at, permissions
             FROM   users
             WHERE  restaurant_id = $1
             ORDER  BY name`,
            [restaurantId]
        );
        const parsePerms = (p) => { try { return JSON.parse(p || '[]'); } catch { return []; } };
        res.json(result.rows.map(u => ({ ...u, permissions: parsePerms(u.permissions) })));
    } catch (err) { next(err); }
};

exports.createUser = async (req, res, next) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { name, email, phone, password, role, pin, permissions } = req.body;
        const restaurantId = req.user.role === 'super_admin'
            ? req.body.restaurant_id
            : req.user.restaurant_id;

        const hash = await bcrypt.hash(password, SALT_ROUNDS);
        const result = await db.query(
            `INSERT INTO users (restaurant_id, name, email, phone, password_hash, role, pin, permissions)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, name, email, role`,
            [restaurantId, name, email || null, phone || null, hash, role, pin || null, JSON.stringify(permissions || [])]
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        if (err.code === '23505') {
            return res.status(409).json({ error: 'Email or phone already registered' });
        }
        next(err);
    }
};

exports.getUser = async (req, res, next) => {
    try {
        const result = await db.query(
            `SELECT id, name, email, phone, role, is_active, last_login, created_at, restaurant_id
             FROM users WHERE id = $1`, [req.params.id]
        );
        if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });

        const user = result.rows[0];
        if (req.user.role !== 'super_admin' && user.restaurant_id !== req.user.restaurant_id) {
            return res.status(403).json({ error: 'Access denied' });
        }
        res.json(user);
    } catch (err) { next(err); }
};

exports.updateUser = async (req, res, next) => {
    try {
        const { name, role, phone, pin, is_active, permissions } = req.body;
        const result = await db.query(
            `UPDATE users SET
                name        = COALESCE($1, name),
                role        = COALESCE($2, role),
                phone       = COALESCE($3, phone),
                pin         = COALESCE($4, pin),
                is_active   = COALESCE($5, is_active),
                permissions = COALESCE($6, permissions)
             WHERE id = $7
             RETURNING id, name, email, role, is_active`,
            [name, role, phone, pin, is_active ?? null, permissions !== undefined ? JSON.stringify(permissions) : null, req.params.id]
        );
        if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });
        res.json(result.rows[0]);
    } catch (err) { next(err); }
};

exports.deleteUser = async (req, res, next) => {
    try {
        await db.query('UPDATE users SET is_active = FALSE WHERE id = $1', [req.params.id]);
        res.json({ message: 'User deactivated' });
    } catch (err) { next(err); }
};

exports.registerPushToken = async (req, res, next) => {
    try {
        const { token, platform, device_id } = req.body;
        await db.query(
            `INSERT INTO push_tokens (user_id, token, platform, device_id)
             VALUES ($1,$2,$3,$4)
             ON CONFLICT (user_id, device_id) DO UPDATE SET token = EXCLUDED.token`,
            [req.params.id, token, platform, device_id]
        );
        res.json({ message: 'Token registered' });
    } catch (err) { next(err); }
};
