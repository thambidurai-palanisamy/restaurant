'use strict';

const { validationResult } = require('express-validator');
const db = require('../config/database');

exports.sendKot = async (req, res, next) => {
    const client = await db.pool.connect();
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { order_id } = req.body;
        const rid = req.user.restaurant_id;

        await client.query('BEGIN');

        const orderCheck = await client.query(
            `SELECT * FROM orders WHERE id=$1 AND restaurant_id=$2`, [order_id, rid]
        );
        if (!orderCheck.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Order not found' });
        }

        // Get items not yet KOT'd
        const items = await client.query(
            `SELECT * FROM order_items WHERE order_id=$1 AND kot_sent=FALSE`, [order_id]
        );
        if (!items.rows.length) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'No new items to send to kitchen' });
        }

        const kotResult = await client.query(
            `INSERT INTO kot (order_id, restaurant_id, items, sent_by)
             VALUES ($1,$2,$3,$4) RETURNING *`,
            [order_id, rid, JSON.stringify(items.rows), req.user.id]
        );

        // Mark items as KOT sent
        await client.query(
            `UPDATE order_items SET kot_sent=TRUE WHERE order_id=$1 AND kot_sent=FALSE`, [order_id]
        );

        // Update order status to in_progress
        await client.query(
            `UPDATE orders SET status='in_progress' WHERE id=$1`, [order_id]
        );

        await client.query('COMMIT');

        // Push KOT to kitchen display
        req.app.get('io').to(`restaurant_${rid}`).emit('kot:new', kotResult.rows[0]);
        res.status(201).json(kotResult.rows[0]);
    } catch (err) {
        await client.query('ROLLBACK');
        next(err);
    } finally {
        client.release();
    }
};

exports.markPrinted = async (req, res, next) => {
    try {
        const r = await db.query(
            `UPDATE kot SET printed_at=NOW(), printed_by=$1 WHERE id=$2 RETURNING *`,
            [req.user.id, req.params.id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'KOT not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

exports.list = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const { printed } = req.query;
        let query = `SELECT k.*, o.order_number, t.table_number
                     FROM kot k
                     JOIN orders o ON o.id = k.order_id
                     LEFT JOIN restaurant_tables t ON t.id = o.table_id
                     WHERE k.restaurant_id=$1`;
        const params = [rid];
        if (printed === 'false') { query += ' AND k.printed_at IS NULL'; }
        query += ' ORDER BY k.sent_at DESC LIMIT 50';

        const r = await db.query(query, params);
        res.json(r.rows);
    } catch (err) { next(err); }
};
