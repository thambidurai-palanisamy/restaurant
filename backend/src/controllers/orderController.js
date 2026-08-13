'use strict';

const { validationResult } = require('express-validator');
const db = require('../config/database');

exports.list = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const { status, table_id, from, to } = req.query;
        const conditions = ['o.restaurant_id = $1'];
        const params = [rid];
        let i = 2;

        if (status)   { conditions.push(`o.status = $${i++}`);                params.push(status); }
        if (table_id) { conditions.push(`o.table_id = $${i++}`);              params.push(table_id); }
        if (from)     { conditions.push(`o.created_at >= $${i++}`);           params.push(from); }
        if (to)       { conditions.push(`o.created_at <= $${i++}`);           params.push(to + ' 23:59:59'); }

        // Two-step fetch for pg-mem compatibility (avoids json_agg + o.* GROUP BY)
        const r = await db.query(
            `SELECT o.id, o.restaurant_id, o.table_id, o.bill_id, o.order_number, o.status,
                    o.notes, o.created_by, o.served_by, o.platform, o.app_version,
                    o.created_at, o.updated_at, t.table_number
             FROM   orders o
             LEFT JOIN restaurant_tables t ON t.id = o.table_id
             WHERE  ${conditions.join(' AND ')}
             ORDER BY o.created_at DESC`, params
        );
        if (!r.rows.length) return res.json([]);
        const orderIds = r.rows.map(row => row.id);
        const placeholders = orderIds.map((_, idx) => `$${idx + 1}`).join(',');
        const itemsResult = await db.query(
            `SELECT id, order_id, menu_item_id, name, price, quantity, notes, is_served, kot_sent
             FROM order_items WHERE order_id IN (${placeholders})`,
            orderIds
        );
        const itemsByOrder = {};
        for (const item of itemsResult.rows) {
            if (!itemsByOrder[item.order_id]) itemsByOrder[item.order_id] = [];
            itemsByOrder[item.order_id].push(item);
        }
        const orders = r.rows.map(o => ({ ...o, items: itemsByOrder[o.id] || [] }));
        res.json(orders);
    } catch (err) { next(err); }
};

exports.get = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const r = await db.query(
            `SELECT o.*, t.table_number
             FROM   orders o
             LEFT JOIN restaurant_tables t ON t.id = o.table_id
             WHERE  o.id = $1 AND o.restaurant_id = $2`,
            [req.params.id, rid]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Order not found' });

        const items = await db.query('SELECT * FROM order_items WHERE order_id = $1', [req.params.id]);
        res.json({ ...r.rows[0], items: items.rows });
    } catch (err) { next(err); }
};

exports.create = async (req, res, next) => {
    const client = await db.pool.connect();
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { table_id, items, notes, platform, app_version } = req.body;
        const rid = req.user.restaurant_id;

        await client.query('BEGIN');

        // Validate table belongs to restaurant
        if (table_id) {
            const tbl = await client.query(
                'SELECT id FROM restaurant_tables WHERE id = $1 AND restaurant_id = $2',
                [table_id, rid]
            );
            if (!tbl.rows.length) {
                await client.query('ROLLBACK');
                return res.status(400).json({ error: 'Invalid table' });
            }
            await client.query(
                `UPDATE restaurant_tables SET status = 'occupied' WHERE id = $1`, [table_id]
            );
        }

        const orderResult = await client.query(
            `INSERT INTO orders (restaurant_id, table_id, notes, created_by, platform, app_version)
             VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
            [rid, table_id || null, notes, req.user.id, platform || 'website', app_version || null]
        );
        const order = orderResult.rows[0];

        // Fetch menu items to snapshot name/price
        const menuIds = items.map(i => i.menu_item_id);
        const menuPlaceholders = menuIds.map((_, idx) => `$${idx + 2}`).join(',');
        const menuRows = await client.query(
            `SELECT id, name, price, tax_rate FROM menu_items
             WHERE restaurant_id = $1 AND id IN (${menuPlaceholders})`,
            [rid, ...menuIds]
        );
        const menuMap = Object.fromEntries(menuRows.rows.map(m => [m.id, m]));

        for (const item of items) {
            const menuItem = menuMap[item.menu_item_id];
            if (!menuItem) {
                await client.query('ROLLBACK');
                return res.status(400).json({ error: `Invalid menu item: ${item.menu_item_id}` });
            }
            await client.query(
                `INSERT INTO order_items (order_id, menu_item_id, name, price, tax_rate, quantity, notes)
                 VALUES ($1,$2,$3,$4,$5,$6,$7)`,
                [order.id, menuItem.id, menuItem.name, menuItem.price,
                 menuItem.tax_rate, item.quantity || 1, item.notes || null]
            );
        }

        await client.query('COMMIT');

        // Notify connected clients
        req.app.get('io').to(`restaurant_${rid}`).emit('order:created', { id: order.id });
        res.status(201).json(order);
    } catch (err) {
        await client.query('ROLLBACK');
        next(err);
    } finally {
        client.release();
    }
};

exports.update = async (req, res, next) => {
    try {
        const { notes, items } = req.body;
        const rid = req.user.restaurant_id;
        const r = await db.query(
            `UPDATE orders SET notes = COALESCE($1, notes)
             WHERE id = $2 AND restaurant_id = $3 RETURNING *`,
            [notes, req.params.id, rid]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Order not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

exports.updateStatus = async (req, res, next) => {
    try {
        const { status, version } = req.body;
        const rid = req.user.restaurant_id;

        // Optimistic locking: if client supplies a version, reject stale writes
        if (version !== undefined) {
            const current = await db.query(
                `SELECT version FROM orders WHERE id = $1 AND restaurant_id = $2`,
                [req.params.id, rid]
            );
            if (!current.rows.length) return res.status(404).json({ error: 'Order not found' });
            if (parseInt(current.rows[0].version) !== parseInt(version)) {
                return res.status(409).json({
                    error: 'Conflict: order was modified by another user',
                    server_version: current.rows[0].version,
                    code: 'OPTIMISTIC_LOCK_CONFLICT',
                });
            }
        }

        const r = await db.query(
            `UPDATE orders
             SET status = $1, version = COALESCE(version, 0) + 1, updated_at = NOW()
             WHERE id = $2 AND restaurant_id = $3 RETURNING *`,
            [status, req.params.id, rid]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Order not found' });
        req.app.get('io').to(`restaurant_${rid}`).emit('order:status', {
            id:      req.params.id,
            status,
            version: r.rows[0].version,
        });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

exports.markItemServed = async (req, res, next) => {
    try {
        const r = await db.query(
            `UPDATE order_items SET is_served = TRUE
             WHERE id = $1 AND order_id = $2 RETURNING *`,
            [req.params.itemId, req.params.id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Order item not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

exports.cancel = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const r = await db.query(
            `UPDATE orders SET status = 'cancelled'
             WHERE id = $1 AND restaurant_id = $2 RETURNING *`,
            [req.params.id, rid]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Order not found' });
        req.app.get('io').to(`restaurant_${rid}`).emit('order:cancelled', { id: req.params.id });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

// Orders that are pending/in_progress/ready/served with no paid bill yet — for billing page
exports.readyForBilling = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        // Fetch orders in active states that are not linked to a paid/closed bill
        const r = await db.query(
            `SELECT o.id, o.order_number, o.status, o.table_id, o.created_at, o.notes,
                    t.table_number
             FROM orders o
             LEFT JOIN restaurant_tables t ON t.id = o.table_id
             LEFT JOIN bills b ON b.id = o.bill_id AND b.status = 'paid'
             WHERE o.restaurant_id = $1
               AND o.status IN ('pending','in_progress','ready','served')
               AND b.id IS NULL
             ORDER BY o.created_at DESC`,
            [rid]
        );
        if (!r.rows.length) return res.json([]);
        const orderIds = r.rows.map(row => row.id);
        const placeholders = orderIds.map((_, i) => `$${i + 1}`).join(',');
        const itemsResult = await db.query(
            `SELECT id, order_id, menu_item_id, name, price, tax_rate, quantity, is_served
             FROM order_items WHERE order_id IN (${placeholders})`,
            orderIds
        );
        const itemsByOrder = {};
        for (const item of itemsResult.rows) {
            if (!itemsByOrder[item.order_id]) itemsByOrder[item.order_id] = [];
            itemsByOrder[item.order_id].push(item);
        }
        res.json(r.rows.map(o => ({ ...o, items: itemsByOrder[o.id] || [] })));
    } catch (err) { next(err); }
};
