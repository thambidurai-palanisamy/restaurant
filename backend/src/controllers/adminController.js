'use strict';

const db = require('../config/database');

const SYSTEM_RESTAURANT = '00000000-0000-0000-0000-000000000001';

// ── Super Admin Dashboard Stats ───────────────────────────────────────────────
// Uses only pg-mem-compatible SQL: no FILTER, no CURRENT_DATE, no DATE_TRUNC,
// no INTERVAL — all date math is done in JS and passed as parameters.
exports.getDashboardStats = async (req, res, next) => {
    try {
        const now        = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
        const todayEnd   = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        const in30days   = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const nowIso     = now.toISOString();

        // ── Restaurant counts (separate simple queries — most compatible) ──────
        const [totalR, activeR, inactiveR, expiredR, expiringSoonR] = await Promise.all([
            db.query(`SELECT COUNT(*) AS c FROM restaurants WHERE id <> $1`, [SYSTEM_RESTAURANT]),
            db.query(`SELECT COUNT(*) AS c FROM restaurants WHERE id <> $1 AND is_active = TRUE`,  [SYSTEM_RESTAURANT]),
            db.query(`SELECT COUNT(*) AS c FROM restaurants WHERE id <> $1 AND is_active = FALSE`, [SYSTEM_RESTAURANT]),
            db.query(
                `SELECT COUNT(*) AS c FROM restaurants
                 WHERE id <> $1 AND sub_expires IS NOT NULL AND sub_expires < $2`,
                [SYSTEM_RESTAURANT, nowIso]
            ),
            db.query(
                `SELECT COUNT(*) AS c FROM restaurants
                 WHERE id <> $1 AND sub_expires IS NOT NULL
                   AND sub_expires >= $2 AND sub_expires <= $3`,
                [SYSTEM_RESTAURANT, nowIso, in30days]
            ),
        ]);

        // ── Global revenue (parameterized date ranges, no SQL date functions) ──
        const [todayRevR, monthRevR, totalRevR, todayBillsR, totalBillsR, activeOrdersR] =
            await Promise.all([
                db.query(
                    `SELECT COALESCE(SUM(total_amount), 0) AS v FROM bills
                     WHERE status = 'paid' AND created_at >= $1 AND created_at < $2`,
                    [todayStart, todayEnd]
                ),
                db.query(
                    `SELECT COALESCE(SUM(total_amount), 0) AS v FROM bills
                     WHERE status = 'paid' AND created_at >= $1`,
                    [monthStart]
                ),
                db.query(`SELECT COALESCE(SUM(total_amount), 0) AS v FROM bills WHERE status = 'paid'`),
                db.query(
                    `SELECT COUNT(*) AS c FROM bills
                     WHERE status = 'paid' AND created_at >= $1 AND created_at < $2`,
                    [todayStart, todayEnd]
                ),
                db.query(`SELECT COUNT(*) AS c FROM bills WHERE status = 'paid'`),
                db.query(
                    `SELECT COUNT(*) AS c FROM orders
                     WHERE status = 'pending' OR status = 'in_progress'`
                ),
            ]);

        // ── Per-restaurant: fetch list then query each one individually ────────
        // Avoids multi-JOIN aggregation issues in pg-mem
        const resListR = await db.query(
            `SELECT id, name, owner_name, is_active, sub_expires, logo_url, subscription
             FROM restaurants WHERE id <> $1 ORDER BY created_at DESC`,
            [SYSTEM_RESTAURANT]
        );

        const perRestaurant = await Promise.all(resListR.rows.map(async (r) => {
            const [rev, activeOrd, users] = await Promise.all([
                db.query(
                    `SELECT
                        COALESCE(SUM(total_amount), 0) AS total,
                        COALESCE(SUM(CASE WHEN created_at >= $2 AND created_at < $3
                                         THEN total_amount ELSE 0 END), 0) AS today,
                        COUNT(*) AS bills
                     FROM bills
                     WHERE restaurant_id = $1 AND status = 'paid'`,
                    [r.id, todayStart, todayEnd]
                ),
                db.query(
                    `SELECT COUNT(*) AS c FROM orders
                     WHERE restaurant_id = $1
                       AND (status = 'pending' OR status = 'in_progress')`,
                    [r.id]
                ),
                db.query(
                    `SELECT COUNT(*) AS c FROM users
                     WHERE restaurant_id = $1 AND role <> 'super_admin'`,
                    [r.id]
                ),
            ]);
            return {
                ...r,
                today_revenue: parseFloat(rev.rows[0]?.today  || 0),
                total_revenue: parseFloat(rev.rows[0]?.total  || 0),
                total_bills:   parseInt(rev.rows[0]?.bills    || 0),
                active_orders: parseInt(activeOrd.rows[0]?.c  || 0),
                user_count:    parseInt(users.rows[0]?.c      || 0),
            };
        }));

        res.json({
            restaurants: {
                total:         parseInt(totalR.rows[0]?.c         || 0),
                active:        parseInt(activeR.rows[0]?.c        || 0),
                inactive:      parseInt(inactiveR.rows[0]?.c      || 0),
                expired:       parseInt(expiredR.rows[0]?.c       || 0),
                expiring_soon: parseInt(expiringSoonR.rows[0]?.c  || 0),
            },
            revenue: {
                today:       parseFloat(todayRevR.rows[0]?.v   || 0),
                month:       parseFloat(monthRevR.rows[0]?.v   || 0),
                total:       parseFloat(totalRevR.rows[0]?.v   || 0),
                total_bills: parseInt(totalBillsR.rows[0]?.c   || 0),
                today_bills: parseInt(todayBillsR.rows[0]?.c   || 0),
            },
            active_orders:   parseInt(activeOrdersR.rows[0]?.c || 0),
            per_restaurant:  perRestaurant,
        });
    } catch (err) { next(err); }
};
