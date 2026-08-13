'use strict';

const jwt    = require('jsonwebtoken');
const db     = require('../config/database');
const logger = require('../config/logger');

/**
 * Middleware: verify JWT and attach user + restaurant context to req.
 */
const authenticate = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Authentication token required' });
    }

    const token = authHeader.split(' ')[1];
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const result  = await db.query(
            `SELECT u.id, u.name, u.email, u.role, u.restaurant_id, u.is_active, u.permissions,
                    r.name AS restaurant_name, r.is_active AS restaurant_active,
                    r.allowed_pages AS restaurant_allowed_pages
             FROM   users u
             JOIN   restaurants r ON r.id = u.restaurant_id
             WHERE  u.id = $1`,
            [decoded.userId]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'User not found' });
        }

        const user = result.rows[0];
        const parseJ = (v, d) => { try { return JSON.parse(v || JSON.stringify(d)); } catch { return d; } };
        user.permissions    = parseJ(user.permissions, []);
        user.allowed_pages  = parseJ(user.restaurant_allowed_pages, null);

        if (!user.is_active) {
            return res.status(401).json({ error: 'Account is deactivated' });
        }
        if (!user.restaurant_active && user.role !== 'super_admin') {
            return res.status(403).json({ error: 'Restaurant account is inactive' });
        }

        req.user = user;
        next();
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return res.status(401).json({ error: 'Token expired' });
        }
        logger.warn('Invalid token attempt:', err.message);
        return res.status(401).json({ error: 'Invalid token' });
    }
};

/**
 * Middleware factory: allow only specified roles.
 * Usage: authorize('admin', 'manager')
 */
const authorize = (...roles) => (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    if (!roles.includes(req.user.role)) {
        return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
};

/**
 * Middleware factory: allow specified roles OR users with the given page permission.
 * Usage: authorizeOrPerm('billing', 'super_admin', 'admin', 'manager', 'cashier')
 */
const authorizeOrPerm = (page, ...roles) => (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    if (roles.includes(req.user.role)) return next();
    const perms = Array.isArray(req.user.permissions) ? req.user.permissions : [];
    if (perms.includes(page)) return next();
    return res.status(403).json({ error: 'Insufficient permissions' });
};

/**
 * Ensure the requested resource belongs to the same restaurant as the caller
 * (or caller is a super_admin).
 */
const sameRestaurant = (req, _res, next) => {
    if (req.user.role === 'super_admin') return next();
    const rid = req.params.restaurantId || req.body.restaurant_id || req.query.restaurant_id;
    if (rid && rid !== req.user.restaurant_id) {
        return _res.status(403).json({ error: 'Access denied to this restaurant' });
    }
    next();
};

module.exports = { authenticate, authorize, authorizeOrPerm, sameRestaurant };
