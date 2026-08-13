'use strict';

const { validationResult } = require('express-validator');
const db = require('../config/database');
const { invalidateCache } = require('../middleware/cache');

// ── Menu Categories ────────────────────────────────────────────────────────────
exports.listCategories = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const result = await db.query(
            `SELECT * FROM menu_categories
             WHERE restaurant_id = $1 AND is_active = TRUE
             ORDER BY sort_order, name`, [rid]
        );
        res.json(result.rows);
    } catch (err) { next(err); }
};

exports.createCategory = async (req, res, next) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { name, description, image_url, sort_order } = req.body;
        const rid = req.user.restaurant_id;
        const r = await db.query(
            `INSERT INTO menu_categories (restaurant_id, name, description, image_url, sort_order)
             VALUES ($1,$2,$3,$4,$5) RETURNING *`,
            [rid, name, description, image_url, sort_order || 0]
        );
        invalidateCache(rid, '/api/v1/menu');
        res.status(201).json(r.rows[0]);
    } catch (err) {
        if (err.code === '23505') return res.status(409).json({ error: 'Category name already exists' });
        next(err);
    }
};

exports.updateCategory = async (req, res, next) => {
    try {
        const { name, description, sort_order, is_active } = req.body;
        const r = await db.query(
            `UPDATE menu_categories SET
                name        = COALESCE($1, name),
                description = COALESCE($2, description),
                sort_order  = COALESCE($3, sort_order),
                is_active   = COALESCE($4, is_active)
             WHERE id = $5 AND restaurant_id = $6 RETURNING *`,
            [name, description, sort_order, is_active, req.params.id, req.user.restaurant_id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Category not found' });
        invalidateCache(req.user.restaurant_id, '/api/v1/menu');
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

exports.deleteCategory = async (req, res, next) => {
    try {
        await db.query(
            `UPDATE menu_categories SET is_active = FALSE
             WHERE id = $1 AND restaurant_id = $2`,
            [req.params.id, req.user.restaurant_id]
        );
        invalidateCache(req.user.restaurant_id, '/api/v1/menu');
        res.json({ message: 'Category deactivated' });
    } catch (err) { next(err); }
};

// ── Menu Items ─────────────────────────────────────────────────────────────────
exports.listItems = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const { category_id, available } = req.query;
        const conditions = ['mi.restaurant_id = $1'];
        const params = [rid];
        let i = 2;

        if (category_id) { conditions.push(`mi.category_id = $${i++}`); params.push(category_id); }
        if (available !== undefined) { conditions.push(`mi.is_available = $${i++}`); params.push(available === 'true'); }

        const r = await db.query(
            `SELECT mi.*, mc.name AS category_name
             FROM   menu_items mi
             LEFT JOIN menu_categories mc ON mc.id = mi.category_id
             WHERE  ${conditions.join(' AND ')}
             ORDER BY mc.sort_order, mi.sort_order, mi.name`, params
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

exports.getItem = async (req, res, next) => {
    try {
        const r = await db.query(
            `SELECT mi.*, mc.name AS category_name
             FROM   menu_items mi
             LEFT JOIN menu_categories mc ON mc.id = mi.category_id
             WHERE  mi.id = $1 AND mi.restaurant_id = $2`,
            [req.params.id, req.user.restaurant_id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Item not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

exports.createItem = async (req, res, next) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { name, description, price, tax_rate, category_id,
                image_url, barcode, is_veg, sort_order } = req.body;
        const rid = req.user.restaurant_id;

        const r = await db.query(
            `INSERT INTO menu_items
                (restaurant_id, category_id, name, description, price, tax_rate,
                 image_url, barcode, is_veg, sort_order)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
            [rid, category_id, name, description, price, tax_rate || 0,
             image_url, barcode, is_veg !== false, sort_order || 0]
        );
        // Notify all connected clients of menu change
        invalidateCache(rid, '/api/v1/menu');
        req.app.get('io').to(`restaurant_${rid}`).emit('menu:updated', r.rows[0]);
        res.status(201).json(r.rows[0]);
    } catch (err) {
        if (err.code === '23505') return res.status(409).json({ error: 'Item name already exists' });
        next(err);
    }
};

exports.updateItem = async (req, res, next) => {
    try {
        const { name, description, price, tax_rate, category_id,
                image_url, barcode, is_veg, is_available, sort_order } = req.body;
        const rid = req.user.restaurant_id;

        const r = await db.query(
            `UPDATE menu_items SET
                name         = COALESCE($1, name),
                description  = COALESCE($2, description),
                price        = COALESCE($3, price),
                tax_rate     = COALESCE($4, tax_rate),
                category_id  = COALESCE($5, category_id),
                image_url    = COALESCE($6, image_url),
                barcode      = COALESCE($7, barcode),
                is_veg       = COALESCE($8, is_veg),
                is_available = COALESCE($9, is_available),
                sort_order   = COALESCE($10, sort_order)
             WHERE id = $11 AND restaurant_id = $12 RETURNING *`,
            [name, description, price, tax_rate, category_id,
             image_url, barcode, is_veg, is_available, sort_order,
             req.params.id, rid]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Item not found' });
        invalidateCache(rid, '/api/v1/menu');
        req.app.get('io').to(`restaurant_${rid}`).emit('menu:updated', r.rows[0]);
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

exports.deleteItem = async (req, res, next) => {
    try {
        await db.query(
            `UPDATE menu_items SET is_available = FALSE
             WHERE id = $1 AND restaurant_id = $2`,
            [req.params.id, req.user.restaurant_id]
        );
        invalidateCache(req.user.restaurant_id, '/api/v1/menu');
        res.json({ message: 'Item removed from menu' });
    } catch (err) { next(err); }
};

exports.popularItems = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const limit = Math.min(parseInt(req.query.limit) || 50, 200);
        const r = await db.query(
            `SELECT bi.menu_item_id, SUM(bi.quantity) AS total_sold
             FROM bill_items bi
             JOIN bills b ON b.id = bi.bill_id
             WHERE b.restaurant_id = $1 AND b.status = 'paid'
               AND bi.menu_item_id IS NOT NULL
             GROUP BY bi.menu_item_id
             ORDER BY total_sold DESC
             LIMIT $2`,
            [rid, limit]
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

exports.uploadItemImage = async (req, res, next) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No image file provided' });
        const imageUrl = `/uploads/menu-items/${req.file.filename}`;
        const r = await db.query(
            `UPDATE menu_items SET image_url = $1
             WHERE id = $2 AND restaurant_id = $3 RETURNING *`,
            [imageUrl, req.params.id, req.user.restaurant_id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Item not found' });
        invalidateCache(req.user.restaurant_id, '/api/v1/menu');
        req.app.get('io').to(`restaurant_${req.user.restaurant_id}`).emit('menu:updated', r.rows[0]);
        res.json({ image_url: imageUrl, item: r.rows[0] });
    } catch (err) { next(err); }
};

exports.toggleAvailability = async (req, res, next) => {
    try {
        const { is_available } = req.body;
        const rid = req.user.restaurant_id;
        const r = await db.query(
            `UPDATE menu_items SET is_available = $1
             WHERE id = $2 AND restaurant_id = $3 RETURNING *`,
            [is_available, req.params.id, rid]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Item not found' });
        req.app.get('io').to(`restaurant_${rid}`).emit('menu:availability', {
            id: r.rows[0].id, is_available: r.rows[0].is_available
        });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};
