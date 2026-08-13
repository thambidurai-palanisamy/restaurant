'use strict';

const { validationResult } = require('express-validator');
const db = require('../config/database');

// ── Helpers ───────────────────────────────────────────────────────────────────
const calcBillTotals = (items, discountPct = 0, discountAmount = 0) => {
    let subtotal = 0;
    let taxTotal = 0;

    items.forEach(item => {
        const lineTotal = parseFloat(item.price) * item.quantity;
        const taxAmt    = lineTotal * (parseFloat(item.tax_rate || 0) / 100);
        subtotal += lineTotal;
        taxTotal += taxAmt;
    });

    const discountCalc = discountAmount > 0
        ? parseFloat(discountAmount)
        : (subtotal * parseFloat(discountPct || 0) / 100);

    const total = subtotal + taxTotal - discountCalc;
    return { subtotal, tax_amount: taxTotal, discount_amount: discountCalc, total_amount: Math.max(0, total) };
};

// ── List Bills ────────────────────────────────────────────────────────────────
exports.list = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const { status, from, to, limit = 50, offset = 0 } = req.query;
        const conditions = ['b.restaurant_id = $1'];
        const params = [rid];
        let i = 2;

        if (status) { conditions.push(`b.status = $${i++}`); params.push(status); }
        if (from)   { conditions.push(`b.created_at >= $${i++}`); params.push(from); }
        if (to)     { conditions.push(`b.created_at <= $${i++}`); params.push(to + ' 23:59:59'); }

        params.push(parseInt(limit), parseInt(offset));

        const r = await db.query(
            `SELECT b.*, u.name AS cashier_name
             FROM   bills b
             LEFT JOIN users u ON u.id = b.cashier_id
             WHERE  ${conditions.join(' AND ')}
             ORDER BY b.created_at DESC
             LIMIT $${i++} OFFSET $${i}`,
            params
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

// ── Get Single Bill ────────────────────────────────────────────────────────────
exports.get = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const billRow = await db.query(
            `SELECT b.*, u.name AS cashier_name
             FROM bills b LEFT JOIN users u ON u.id = b.cashier_id
             WHERE b.id = $1 AND b.restaurant_id = $2`,
            [req.params.id, rid]
        );
        if (!billRow.rows.length) return res.status(404).json({ error: 'Bill not found' });

        const itemsRow = await db.query(
            'SELECT * FROM bill_items WHERE bill_id = $1', [req.params.id]
        );
        const paymentsRow = await db.query(
            'SELECT * FROM payments WHERE bill_id = $1', [req.params.id]
        );

        res.json({ ...billRow.rows[0], items: itemsRow.rows, payments: paymentsRow.rows });
    } catch (err) { next(err); }
};

// ── Create Bill ────────────────────────────────────────────────────────────────
exports.create = async (req, res, next) => {
    const client = await db.pool.connect();
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { order_id, order_ids, items, discount_pct, discount_amount, notes, platform, app_version } = req.body;
        const rid = req.user.restaurant_id;
        // Support single order_id OR array of order_ids
        const allOrderIds = order_ids && order_ids.length ? order_ids : (order_id ? [order_id] : []);

        await client.query('BEGIN');

        // Verify all items belong to this restaurant
        const itemIds = items.map(i => i.menu_item_id).filter(Boolean);
        if (itemIds.length) {
            const placeholders = itemIds.map((_, idx) => `$${idx + 2}`).join(',');
            const menuCheck = await client.query(
                `SELECT id FROM menu_items WHERE restaurant_id = $1 AND id IN (${placeholders})`,
                [rid, ...itemIds]
            );
            if (menuCheck.rows.length !== itemIds.length) {
                await client.query('ROLLBACK');
                return res.status(400).json({ error: 'One or more menu items are invalid' });
            }
        }

        const totals = calcBillTotals(items, discount_pct, discount_amount);

        const billResult = await client.query(
            `INSERT INTO bills
                (restaurant_id, order_id, subtotal, discount_pct, discount_amount,
                 tax_amount, total_amount, notes, cashier_id, platform, app_version)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
            [rid, allOrderIds[0] || null, totals.subtotal, discount_pct || 0, totals.discount_amount,
             totals.tax_amount, totals.total_amount, notes, req.user.id,
             platform || 'website', app_version || null]
        );
        const bill = billResult.rows[0];

        // Insert bill items
        for (const item of items) {
            const lineTotal = parseFloat(item.price) * item.quantity;
            const taxTotal  = lineTotal * (parseFloat(item.tax_rate || 0) / 100);
            await client.query(
                `INSERT INTO bill_items
                    (bill_id, menu_item_id, name, price, tax_rate, quantity, line_total, tax_total)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
                [bill.id, item.menu_item_id || null, item.name, item.price,
                 item.tax_rate || 0, item.quantity, lineTotal, taxTotal]
            );
        }

        // Link all orders to this bill
        for (const oid of allOrderIds) {
            await client.query('UPDATE orders SET bill_id = $1 WHERE id = $2', [bill.id, oid]);
        }

        await client.query('COMMIT');

        req.app.get('io').to(`restaurant_${rid}`).emit('bill:created', { id: bill.id });
        res.status(201).json(bill);
    } catch (err) {
        await client.query('ROLLBACK');
        next(err);
    } finally {
        client.release();
    }
};

// ── Update Items on Open Bill ─────────────────────────────────────────────────
exports.updateItems = async (req, res, next) => {
    const client = await db.pool.connect();
    try {
        const { items, discount_pct, discount_amount } = req.body;
        const rid = req.user.restaurant_id;

        await client.query('BEGIN');
        const billCheck = await client.query(
            `SELECT * FROM bills WHERE id = $1 AND restaurant_id = $2 AND status = 'open'`,
            [req.params.id, rid]
        );
        if (!billCheck.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Open bill not found' });
        }

        await client.query('DELETE FROM bill_items WHERE bill_id = $1', [req.params.id]);
        const totals = calcBillTotals(items, discount_pct, discount_amount);

        for (const item of items) {
            const lineTotal = parseFloat(item.price) * item.quantity;
            const taxTotal  = lineTotal * (parseFloat(item.tax_rate || 0) / 100);
            await client.query(
                `INSERT INTO bill_items (bill_id, menu_item_id, name, price, tax_rate, quantity, line_total, tax_total)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
                [req.params.id, item.menu_item_id || null, item.name, item.price,
                 item.tax_rate || 0, item.quantity, lineTotal, taxTotal]
            );
        }

        const updatedBill = await client.query(
            `UPDATE bills SET subtotal=$1, tax_amount=$2, discount_amount=$3, total_amount=$4
             WHERE id=$5 RETURNING *`,
            [totals.subtotal, totals.tax_amount, totals.discount_amount, totals.total_amount, req.params.id]
        );
        await client.query('COMMIT');
        res.json(updatedBill.rows[0]);
    } catch (err) {
        await client.query('ROLLBACK');
        next(err);
    } finally {
        client.release();
    }
};

// ── Apply Discount ─────────────────────────────────────────────────────────────
exports.applyDiscount = async (req, res, next) => {
    try {
        const { discount_pct, discount_amount } = req.body;
        const rid = req.user.restaurant_id;

        const billItems = await db.query(
            'SELECT * FROM bill_items WHERE bill_id = $1', [req.params.id]
        );
        const totals = calcBillTotals(billItems.rows, discount_pct, discount_amount);

        const r = await db.query(
            `UPDATE bills SET
                discount_pct    = COALESCE($1, discount_pct),
                discount_amount = $2,
                total_amount    = $3
             WHERE id = $4 AND restaurant_id = $5 AND status = 'open' RETURNING *`,
            [discount_pct, totals.discount_amount, totals.total_amount, req.params.id, rid]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Open bill not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

// ── Add Payment ────────────────────────────────────────────────────────────────
exports.addPayment = async (req, res, next) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { method, amount, reference, platform, app_version } = req.body;
        const rid = req.user.restaurant_id;

        const billCheck = await db.query(
            `SELECT * FROM bills WHERE id = $1 AND restaurant_id = $2 AND status != 'cancelled'`,
            [req.params.id, rid]
        );
        if (!billCheck.rows.length) return res.status(404).json({ error: 'Bill not found' });
        if (billCheck.rows[0].status === 'paid') return res.status(400).json({ error: 'Bill already paid' });

        const r = await db.query(
            `INSERT INTO payments (bill_id, restaurant_id, method, amount, reference, processed_by, platform)
             VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
            [req.params.id, rid, method, amount, reference, req.user.id, platform || 'website']
        );
        res.status(201).json(r.rows[0]);
    } catch (err) { next(err); }
};

// ── Close Bill ─────────────────────────────────────────────────────────────────
exports.close = async (req, res, next) => {
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const rid = req.user.restaurant_id;

        // Fetch bill and paid total separately (pg-mem GROUP BY b.* compat)
        const billOnly = await client.query(
            `SELECT * FROM bills WHERE id = $1 AND restaurant_id = $2 AND status = 'open'`,
            [req.params.id, rid]
        );
        const paidSum = await client.query(
            `SELECT COALESCE(SUM(amount), 0) AS paid_total FROM payments WHERE bill_id = $1`,
            [req.params.id]
        );
        const bill = { rows: billOnly.rows.length ? [{ ...billOnly.rows[0], paid_total: paidSum.rows[0].paid_total }] : [] };
        if (!bill.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Open bill not found' });
        }

        const { total_amount, paid_total } = bill.rows[0];
        if (parseFloat(paid_total) < parseFloat(total_amount)) {
            await client.query('ROLLBACK');
            return res.status(400).json({
                error: 'Insufficient payment',
                total: total_amount,
                paid: paid_total,
                due: total_amount - paid_total
            });
        }

        const closed = await client.query(
            `UPDATE bills SET status = 'paid', paid_at = NOW()
             WHERE id = $1 RETURNING *`,
            [req.params.id]
        );

        // Free table if any linked order has a table (check all linked orders)
        const linkedOrdersRes = await client.query(
            `SELECT DISTINCT table_id FROM orders WHERE bill_id = $1 AND table_id IS NOT NULL`,
            [req.params.id]
        );
        for (const row of linkedOrdersRes.rows) {
            await client.query(
                `UPDATE restaurant_tables SET status = 'available' WHERE id = $1`,
                [row.table_id]
            );
        }

        // Deduct inventory stock for each billed item that has a linked inventory entry
        const billItemsRes = await client.query(
            `SELECT menu_item_id, quantity FROM bill_items WHERE bill_id = $1`,
            [req.params.id]
        );
        for (const bi of billItemsRes.rows) {
            if (!bi.menu_item_id) continue;
            // Find inventory entries for this menu item (non-expired, with stock)
            const invRows = await client.query(
                `SELECT id, quantity FROM inventory
                 WHERE restaurant_id = $1 AND menu_item_id = $2
                   AND quantity > 0
                 ORDER BY expiry_date ASC`,   // consume soonest-expiring first
                [rid, bi.menu_item_id]
            );
            let remaining = parseFloat(bi.quantity);
            for (const inv of invRows.rows) {
                if (remaining <= 0) break;
                const available = parseFloat(inv.quantity);
                const deduct   = Math.min(available, remaining);
                await client.query(
                    `UPDATE inventory SET quantity = quantity - $1, updated_at = NOW()
                     WHERE id = $2`,
                    [deduct, inv.id]
                );
                remaining -= deduct;
            }
        }

        await client.query('COMMIT');
        req.app.get('io').to(`restaurant_${rid}`).emit('bill:closed', { id: req.params.id });
        res.json(closed.rows[0]);
    } catch (err) {
        await client.query('ROLLBACK');
        next(err);
    } finally {
        client.release();
    }
};

// ── Refund ─────────────────────────────────────────────────────────────────────
exports.refund = async (req, res, next) => {
    try {
        const r = await db.query(
            `UPDATE bills SET status = 'refunded'
             WHERE id = $1 AND restaurant_id = $2 AND status = 'paid' RETURNING *`,
            [req.params.id, req.user.restaurant_id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Paid bill not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

// ── Receipt ────────────────────────────────────────────────────────────────────
exports.receipt = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const bRow = await db.query(
            `SELECT b.*, r.name AS restaurant_name, r.address, r.phone AS restaurant_phone,
                    r.tax_id, u.name AS cashier_name
             FROM   bills b
             JOIN   restaurants r ON r.id = b.restaurant_id
             LEFT JOIN users u  ON u.id  = b.cashier_id
             WHERE  b.id = $1 AND b.restaurant_id = $2`,
            [req.params.id, rid]
        );
        if (!bRow.rows.length) return res.status(404).json({ error: 'Bill not found' });

        const items    = (await db.query('SELECT * FROM bill_items WHERE bill_id = $1', [req.params.id])).rows;
        const payments = (await db.query('SELECT * FROM payments   WHERE bill_id = $1', [req.params.id])).rows;

        res.json({ bill: bRow.rows[0], items, payments });
    } catch (err) { next(err); }
};
