'use strict';

/**
 * Sync Controller — Local-First Architecture
 *
 * Accepts a batch of offline operations (created while the client had no
 * internet) and applies them server-side with conflict detection.
 *
 * POST /api/v1/sync
 * Body: { operations: Operation[] }
 *
 * Operation shape:
 *   { op_type, client_id?, entity_id?, version?, payload, client_ts }
 *
 * Supported op_types:
 *   create_order | update_order_status | create_bill | update_inventory
 *
 * Returns: { results: Result[], server_ts }
 *
 * Result shape:
 *   { client_id?, entity_id?, status, server_id?, data?, conflict_data?, error? }
 *   status: "applied" | "conflict" | "already_applied" | "error"
 */

const db     = require('../config/database');
const logger = require('../config/logger');
const { v4: uuidv4 } = require('uuid');

// ── Helpers ────────────────────────────────────────────────────────────────────
const safe = v => (v === undefined ? null : v);

/** Log sync operations for audit trail */
async function logSync(client, restaurantId, userId, opType, entityId, status, detail) {
    try {
        await client.query(
            `INSERT INTO sync_log
             (restaurant_id, user_id, op_type, entity_id, status, detail)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [restaurantId, userId, opType, safe(entityId), status, safe(detail)]
        );
    } catch (_) { /* non-critical */ }
}

// ── Operation Handlers ─────────────────────────────────────────────────────────

async function applyCreateOrder(client, rid, userId, op) {
    const { payload, client_id, client_ts } = op;

    // Idempotency: check if already synced by client_id
    if (client_id) {
        const dup = await client.query(
            `SELECT id FROM orders WHERE client_id = $1 AND restaurant_id = $2`,
            [client_id, rid]
        );
        if (dup.rows.length) {
            return { client_id, status: 'already_applied', server_id: dup.rows[0].id };
        }
    }

    const { table_id, items = [], notes, platform = 'website', app_version } = payload;

    if (table_id) {
        const tbl = await client.query(
            `SELECT id FROM restaurant_tables WHERE id = $1 AND restaurant_id = $2`,
            [table_id, rid]
        );
        if (!tbl.rows.length) {
            return { client_id, status: 'error', error: 'Invalid table' };
        }
        await client.query(
            `UPDATE restaurant_tables SET status = 'occupied' WHERE id = $1`, [table_id]
        );
    }

    const orderId = uuidv4();
    const createdAt = client_ts ? new Date(client_ts) : new Date();

    await client.query(
        `INSERT INTO orders
         (id, restaurant_id, table_id, notes, created_by, platform, app_version, client_id, created_at, updated_at, version)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,1)`,
        [orderId, rid, safe(table_id), safe(notes), userId,
         platform, safe(app_version), safe(client_id), createdAt]
    );

    if (items.length) {
        const menuIds = items.map(i => i.menu_item_id);
        const ph = menuIds.map((_, idx) => `$${idx + 2}`).join(',');
        const menuRows = await client.query(
            `SELECT id, name, price, tax_rate FROM menu_items
             WHERE restaurant_id = $1 AND id IN (${ph})`,
            [rid, ...menuIds]
        );
        const menuMap = Object.fromEntries(menuRows.rows.map(m => [m.id, m]));

        for (const item of items) {
            const mi = menuMap[item.menu_item_id];
            if (!mi) continue; // skip unknown items — don't fail the whole order
            await client.query(
                `INSERT INTO order_items
                 (order_id, menu_item_id, name, price, tax_rate, quantity, notes)
                 VALUES ($1,$2,$3,$4,$5,$6,$7)`,
                [orderId, mi.id, mi.name, mi.price, mi.tax_rate,
                 item.quantity || 1, safe(item.notes)]
            );
        }
    }

    return { client_id, status: 'applied', server_id: orderId };
}

async function applyUpdateOrderStatus(client, rid, op) {
    const { entity_id, version, payload } = op;
    const { status: newStatus } = payload;

    const current = await client.query(
        `SELECT id, status, version FROM orders WHERE id = $1 AND restaurant_id = $2`,
        [entity_id, rid]
    );
    if (!current.rows.length) {
        return { entity_id, status: 'error', error: 'Order not found' };
    }

    const row = current.rows[0];

    // Conflict detection: client must supply the version it last saw
    if (version !== undefined && row.version !== null && parseInt(row.version) !== parseInt(version)) {
        return {
            entity_id,
            status: 'conflict',
            server_version: row.version,
            conflict_data: { status: row.status, version: row.version },
        };
    }

    await client.query(
        `UPDATE orders
         SET status = $1, version = COALESCE(version, 0) + 1, updated_at = NOW()
         WHERE id = $2 AND restaurant_id = $3`,
        [newStatus, entity_id, rid]
    );

    return { entity_id, status: 'applied' };
}

async function applyCreateBill(client, rid, userId, op) {
    const { payload, client_id } = op;

    if (client_id) {
        const dup = await client.query(
            `SELECT id FROM bills WHERE client_id = $1 AND restaurant_id = $2`,
            [client_id, rid]
        );
        if (dup.rows.length) {
            return { client_id, status: 'already_applied', server_id: dup.rows[0].id };
        }
    }

    const {
        order_id, items = [], discount_pct = 0, discount_amount = 0,
        notes, platform = 'website', app_version,
    } = payload;

    let subtotal = 0, taxTotal = 0;
    items.forEach(item => {
        const line = parseFloat(item.price) * item.quantity;
        subtotal += line;
        taxTotal += line * (parseFloat(item.tax_rate || 0) / 100);
    });
    const disc = discount_amount > 0
        ? parseFloat(discount_amount)
        : (subtotal * parseFloat(discount_pct) / 100);
    const total = Math.max(0, subtotal + taxTotal - disc);

    const billId = uuidv4();
    await client.query(
        `INSERT INTO bills
         (id, restaurant_id, order_id, subtotal, discount_amount, discount_pct,
          tax_amount, total_amount, status, notes, created_by, cashier_id,
          platform, app_version, client_id, version)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'open',$9,$10,$10,$11,$12,$13,1)`,
        [billId, rid, safe(order_id), subtotal, disc, discount_pct,
         taxTotal, total, safe(notes), userId, platform, safe(app_version), safe(client_id)]
    );

    for (const item of items) {
        const line = parseFloat(item.price) * item.quantity;
        const tax  = line * (parseFloat(item.tax_rate || 0) / 100);
        await client.query(
            `INSERT INTO bill_items
             (bill_id, menu_item_id, name, price, tax_rate, quantity, line_total, tax_total)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [billId, safe(item.menu_item_id), item.name, item.price,
             item.tax_rate || 0, item.quantity, line, tax]
        );
    }

    return { client_id, status: 'applied', server_id: billId };
}

async function applyUpdateInventory(client, rid, op) {
    const { entity_id, version, payload } = op;
    const { quantity_delta, quantity_absolute, notes } = payload;

    const current = await client.query(
        `SELECT id, quantity, version FROM inventory WHERE id = $1 AND restaurant_id = $2`,
        [entity_id, rid]
    );
    if (!current.rows.length) {
        return { entity_id, status: 'error', error: 'Inventory item not found' };
    }

    const row = current.rows[0];

    if (version !== undefined && row.version !== null && parseInt(row.version) !== parseInt(version)) {
        return {
            entity_id,
            status: 'conflict',
            server_version: row.version,
            conflict_data: { quantity: row.quantity, version: row.version },
        };
    }

    if (quantity_absolute !== undefined) {
        await client.query(
            `UPDATE inventory
             SET quantity = $1, notes = COALESCE($2, notes),
                 version = COALESCE(version, 0) + 1, updated_at = NOW()
             WHERE id = $3 AND restaurant_id = $4`,
            [quantity_absolute, safe(notes), entity_id, rid]
        );
    } else if (quantity_delta !== undefined) {
        await client.query(
            `UPDATE inventory
             SET quantity = quantity + $1, notes = COALESCE($2, notes),
                 version = COALESCE(version, 0) + 1, updated_at = NOW()
             WHERE id = $3 AND restaurant_id = $4`,
            [quantity_delta, safe(notes), entity_id, rid]
        );
    } else {
        return { entity_id, status: 'error', error: 'No quantity field provided' };
    }

    return { entity_id, status: 'applied' };
}

// ── Main Sync Handler ──────────────────────────────────────────────────────────
exports.sync = async (req, res, next) => {
    const { operations = [] } = req.body;
    const rid    = req.user.restaurant_id;
    const userId = req.user.id;

    if (!Array.isArray(operations) || operations.length === 0) {
        return res.json({ results: [], server_ts: new Date().toISOString() });
    }

    if (operations.length > 500) {
        return res.status(400).json({ error: 'Batch too large (max 500 operations)' });
    }

    const client  = await db.pool.connect();
    const results = [];

    try {
        await client.query('BEGIN');

        for (const op of operations) {
            const { op_type } = op;
            let result;

            try {
                switch (op_type) {
                    case 'create_order':
                        result = await applyCreateOrder(client, rid, userId, op);
                        break;
                    case 'update_order_status':
                        result = await applyUpdateOrderStatus(client, rid, op);
                        break;
                    case 'create_bill':
                        result = await applyCreateBill(client, rid, userId, op);
                        break;
                    case 'update_inventory':
                        result = await applyUpdateInventory(client, rid, op);
                        break;
                    default:
                        result = { op_type, status: 'error', error: `Unknown op_type: ${op_type}` };
                }
            } catch (opErr) {
                logger.warn('Sync op error:', opErr.message, op);
                result = {
                    client_id:  op.client_id,
                    entity_id:  op.entity_id,
                    op_type,
                    status:    'error',
                    error:     opErr.message,
                };
            }

            result.op_type = op_type;
            results.push(result);
            await logSync(client, rid, userId, op_type,
                result.server_id || op.entity_id, result.status, result.error || null);
        }

        await client.query('COMMIT');

        // Notify restaurant room of sync completion for real-time consistency
        const io = req.app.get('io');
        if (io) {
            io.to(`restaurant_${rid}`).emit('sync:applied', {
                user_id: userId,
                ops: results.filter(r => r.status === 'applied').length,
            });
        }

        res.json({ results, server_ts: new Date().toISOString() });
    } catch (err) {
        await client.query('ROLLBACK');
        next(err);
    } finally {
        client.release();
    }
};

/**
 * GET /api/v1/sync/delta?since=<ISO timestamp>
 * Returns all records changed since the given timestamp so clients can
 * pull updates after coming back online.
 */
exports.delta = async (req, res, next) => {
    try {
        const rid   = req.user.restaurant_id;
        const since = req.query.since ? new Date(req.query.since) : new Date(0);

        const [orders, menuItems, tables, inventory] = await Promise.all([
            db.query(
                `SELECT o.id, o.status, o.version, o.updated_at, o.table_id, o.notes
                 FROM orders o
                 WHERE o.restaurant_id = $1 AND o.updated_at > $2
                 ORDER BY o.updated_at DESC LIMIT 200`,
                [rid, since]
            ),
            db.query(
                `SELECT id, name, price, tax_rate, category_id, is_available, is_veg, updated_at
                 FROM menu_items
                 WHERE restaurant_id = $1 AND updated_at > $2
                 ORDER BY updated_at DESC LIMIT 500`,
                [rid, since]
            ),
            db.query(
                `SELECT id, table_number, status, capacity, floor, updated_at
                 FROM restaurant_tables
                 WHERE restaurant_id = $1 AND updated_at > $2`,
                [rid, since]
            ),
            db.query(
                `SELECT id, name, quantity, unit, version, updated_at
                 FROM inventory
                 WHERE restaurant_id = $1 AND updated_at > $2 LIMIT 200`,
                [rid, since]
            ),
        ]);

        res.json({
            server_ts:  new Date().toISOString(),
            orders:     orders.rows,
            menu_items: menuItems.rows,
            tables:     tables.rows,
            inventory:  inventory.rows,
        });
    } catch (err) { next(err); }
};
