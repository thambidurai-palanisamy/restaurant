'use strict';

const { validationResult } = require('express-validator');
const db = require('../config/database');

// ── List all stock entries ────────────────────────────────────────────────────
exports.list = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const { category, menu_item_id } = req.query;
        const conditions = ['i.restaurant_id = $1'];
        const params = [rid];
        let idx = 2;

        if (category)    { conditions.push(`i.category = $${idx++}`);     params.push(category); }
        if (menu_item_id){ conditions.push(`i.menu_item_id = $${idx++}`); params.push(menu_item_id); }

        const r = await db.query(
            `SELECT i.*, m.name AS menu_item_name, u.name AS added_by_name
             FROM inventory i
             LEFT JOIN menu_items m ON m.id = i.menu_item_id
             LEFT JOIN users u      ON u.id = i.added_by
             WHERE ${conditions.join(' AND ')}
             ORDER BY i.created_at DESC`,
            params
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

// ── Get single stock entry ────────────────────────────────────────────────────
exports.get = async (req, res, next) => {
    try {
        const r = await db.query(
            `SELECT i.*, m.name AS menu_item_name, u.name AS added_by_name
             FROM inventory i
             LEFT JOIN menu_items m ON m.id = i.menu_item_id
             LEFT JOIN users u      ON u.id = i.added_by
             WHERE i.id = $1 AND i.restaurant_id = $2`,
            [req.params.id, req.user.restaurant_id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Stock entry not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

// ── Add stock entry ───────────────────────────────────────────────────────────
exports.create = async (req, res, next) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const {
            menu_item_id, name, description, category,
            purchase_price, selling_price, tax_rate,
            quantity, unit, expiry_date, batch_number, notes
        } = req.body;
        const rid = req.user.restaurant_id;

        // If menu_item_id provided, verify it belongs to this restaurant
        if (menu_item_id) {
            const m = await db.query(
                'SELECT id, name FROM menu_items WHERE id = $1 AND restaurant_id = $2',
                [menu_item_id, rid]
            );
            if (!m.rows.length) return res.status(400).json({ error: 'Invalid menu item' });
        }

        const r = await db.query(
            `INSERT INTO inventory
                (restaurant_id, menu_item_id, name, description, category,
                 purchase_price, selling_price, tax_rate, quantity, unit,
                 expiry_date, batch_number, added_by, notes)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
             RETURNING *`,
            [rid, menu_item_id || null, name, description || null, category || null,
             purchase_price || 0, selling_price || 0, tax_rate || 0,
             quantity, unit || 'pcs', expiry_date || null,
             batch_number || null, req.user.id, notes || null]
        );
        res.status(201).json(r.rows[0]);
    } catch (err) { next(err); }
};

// ── Update stock entry ────────────────────────────────────────────────────────
exports.update = async (req, res, next) => {
    try {
        const {
            name, description, category,
            purchase_price, selling_price, tax_rate,
            quantity, unit, expiry_date, batch_number, notes
        } = req.body;
        const rid = req.user.restaurant_id;

        const r = await db.query(
            `UPDATE inventory SET
                name           = COALESCE($1, name),
                description    = COALESCE($2, description),
                category       = COALESCE($3, category),
                purchase_price = COALESCE($4, purchase_price),
                selling_price  = COALESCE($5, selling_price),
                tax_rate       = COALESCE($6, tax_rate),
                quantity       = COALESCE($7, quantity),
                unit           = COALESCE($8, unit),
                expiry_date    = COALESCE($9, expiry_date),
                batch_number   = COALESCE($10, batch_number),
                notes          = COALESCE($11, notes),
                updated_at     = NOW()
             WHERE id = $12 AND restaurant_id = $13
             RETURNING *`,
            [name, description, category, purchase_price, selling_price,
             tax_rate, quantity, unit, expiry_date, batch_number, notes,
             req.params.id, rid]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Stock entry not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

// ── Delete stock entry ────────────────────────────────────────────────────────
exports.remove = async (req, res, next) => {
    try {
        const r = await db.query(
            'DELETE FROM inventory WHERE id = $1 AND restaurant_id = $2 RETURNING id',
            [req.params.id, req.user.restaurant_id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Stock entry not found' });
        res.json({ message: 'Deleted' });
    } catch (err) { next(err); }
};

// ── Stock report ──────────────────────────────────────────────────────────────
// Returns all stock with expiry status flags
exports.report = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const today     = new Date().toISOString().split('T')[0];
        const threeDays = new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0];

        const r = await db.query(
            `SELECT i.*, m.name AS menu_item_name, u.name AS added_by_name
             FROM inventory i
             LEFT JOIN menu_items m ON m.id = i.menu_item_id
             LEFT JOIN users u      ON u.id = i.added_by
             WHERE i.restaurant_id = $1
             ORDER BY i.expiry_date ASC, i.name ASC`,
            [rid]
        );

        const rows = r.rows.map(row => {
            let expiry_status = 'ok';
            if (row.expiry_date) {
                if (row.expiry_date <= today)       expiry_status = 'expired';
                else if (row.expiry_date <= threeDays) expiry_status = 'expiring_soon';
            }
            return { ...row, expiry_status };
        });

        // Summary counts
        const summary = {
            total:          rows.length,
            expired:        rows.filter(r => r.expiry_status === 'expired').length,
            expiring_soon:  rows.filter(r => r.expiry_status === 'expiring_soon').length,
            ok:             rows.filter(r => r.expiry_status === 'ok').length,
        };

        res.json({ summary, items: rows });
    } catch (err) { next(err); }
};
