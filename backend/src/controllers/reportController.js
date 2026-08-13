'use strict';

const db   = require('../config/database');
const XLSX = require('xlsx');
const PDFDocument = require('pdfkit');

// ── Date helpers ──────────────────────────────────────────────────────────────
const dateRange = (req) => {
    const from = req.query.from || new Date(new Date().setDate(1)).toISOString().split('T')[0];
    const to   = req.query.to   || new Date().toISOString().split('T')[0];
    return { from, to: to + ' 23:59:59' };
};

// ── Dashboard Summary ──────────────────────────────────────────────────────────
exports.dashboard = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const today = new Date().toISOString().split('T')[0];

        const todayStr = today;
        const tomorrowStr = new Date(new Date(today).getTime() + 86400000).toISOString().split('T')[0];

        const [sales, orders, topItems, recentBills] = await Promise.all([
            db.query(
                `SELECT
                    COUNT(CASE WHEN status='paid' THEN 1 END)                                          AS total_bills,
                    COALESCE(SUM(CASE WHEN status='paid' THEN total_amount ELSE 0 END), 0)             AS total_revenue,
                    COALESCE(SUM(CASE WHEN status='paid' AND paid_at >= $2 AND paid_at < $3 THEN total_amount ELSE 0 END), 0) AS today_revenue
                 FROM bills WHERE restaurant_id=$1`, [rid, todayStr, tomorrowStr]
            ),
            db.query(
                `SELECT status, COUNT(*) AS count
                 FROM orders WHERE restaurant_id=$1
                   AND created_at >= $2 AND created_at < $3
                 GROUP BY status`, [rid, todayStr, tomorrowStr]
            ),
            db.query(
                `SELECT bi.name, SUM(bi.quantity) AS sold_qty, SUM(bi.line_total) AS revenue
                 FROM bill_items bi
                 JOIN bills b ON b.id = bi.bill_id
                 WHERE b.restaurant_id=$1 AND b.status='paid'
                   AND b.paid_at >= $2 AND b.paid_at < $3
                 GROUP BY bi.name ORDER BY sold_qty DESC LIMIT 5`, [rid, todayStr, tomorrowStr]
            ),
            db.query(
                `SELECT id, bill_number, total_amount, status, created_at
                 FROM bills WHERE restaurant_id=$1
                 ORDER BY created_at DESC LIMIT 10`, [rid]
            ),
        ]);

        res.json({
            summary:     sales.rows[0],
            orderStatus: orders.rows,
            topItems:    topItems.rows,
            recentBills: recentBills.rows,
        });
    } catch (err) { next(err); }
};

// ── Sales Report ───────────────────────────────────────────────────────────────
exports.sales = async (req, res, next) => {
    try {
        const { from, to } = dateRange(req);
        const rid = req.user.restaurant_id;

        const r = await db.query(
            `SELECT
                date(paid_at)             AS date,
                COUNT(*)                  AS bill_count,
                SUM(subtotal)             AS subtotal,
                SUM(discount_amount)      AS total_discount,
                SUM(tax_amount)           AS total_tax,
                SUM(total_amount)         AS total_revenue
             FROM bills
             WHERE restaurant_id=$1 AND status='paid'
               AND paid_at BETWEEN $2 AND $3
             GROUP BY date(paid_at)
             ORDER BY date`, [rid, from, to]
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

// ── Item-wise Sales ────────────────────────────────────────────────────────────
exports.itemWise = async (req, res, next) => {
    try {
        const { from, to } = dateRange(req);
        const rid = req.user.restaurant_id;

        const r = await db.query(
            `SELECT
                bi.name,
                bi.menu_item_id,
                SUM(bi.quantity)   AS qty_sold,
                SUM(bi.line_total) AS revenue,
                SUM(bi.tax_total)  AS tax_collected
             FROM bill_items bi
             JOIN bills b ON b.id = bi.bill_id
             WHERE b.restaurant_id=$1 AND b.status='paid'
               AND b.paid_at BETWEEN $2 AND $3
             GROUP BY bi.name, bi.menu_item_id
             ORDER BY qty_sold DESC`, [rid, from, to]
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

// ── Payment Methods ────────────────────────────────────────────────────────────
exports.paymentMethods = async (req, res, next) => {
    try {
        const { from, to } = dateRange(req);
        const rid = req.user.restaurant_id;

        const r = await db.query(
            `SELECT method, COUNT(*) AS txn_count, SUM(amount) AS total_amount
             FROM payments p
             JOIN bills b ON b.id = p.bill_id
             WHERE p.restaurant_id=$1 AND b.status='paid'
               AND p.created_at BETWEEN $2 AND $3
             GROUP BY method`, [rid, from, to]
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

// ── Tax Report ─────────────────────────────────────────────────────────────────
exports.taxReport = async (req, res, next) => {
    try {
        const { from, to } = dateRange(req);
        const rid = req.user.restaurant_id;

        const r = await db.query(
            `SELECT
                bi.tax_rate,
                SUM(bi.line_total) AS taxable_amount,
                SUM(bi.tax_total)  AS tax_collected
             FROM bill_items bi
             JOIN bills b ON b.id = bi.bill_id
             WHERE b.restaurant_id=$1 AND b.status='paid'
               AND b.paid_at BETWEEN $2 AND $3
             GROUP BY bi.tax_rate
             ORDER BY bi.tax_rate`, [rid, from, to]
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

// ── Staff Performance ──────────────────────────────────────────────────────────
exports.staffPerformance = async (req, res, next) => {
    try {
        const { from, to } = dateRange(req);
        const rid = req.user.restaurant_id;

        const r = await db.query(
            `SELECT
                u.id, u.name, u.role,
                COUNT(b.id)        AS bills_handled,
                SUM(b.total_amount) AS revenue_handled,
                COUNT(o.id)        AS orders_created
             FROM users u
             LEFT JOIN bills  b ON b.cashier_id   = u.id AND b.status='paid'
               AND b.paid_at BETWEEN $2 AND $3
             LEFT JOIN orders o ON o.created_by    = u.id
               AND o.created_at BETWEEN $2 AND $3
             WHERE u.restaurant_id=$1
             GROUP BY u.id, u.name, u.role
             ORDER BY revenue_handled DESC`, [rid, from, to]
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

// ── Hourly Sales ────────────────────────────────────────────────────────────────
exports.hourlySales = async (req, res, next) => {
    try {
        const { from, to } = dateRange(req);
        const rid = req.user.restaurant_id;

        const r = await db.query(
            `SELECT
                EXTRACT(HOUR FROM paid_at) AS hour,
                COUNT(*)                   AS bill_count,
                SUM(total_amount)          AS revenue
             FROM bills
             WHERE restaurant_id=$1 AND status='paid'
               AND paid_at BETWEEN $2 AND $3
             GROUP BY EXTRACT(HOUR FROM paid_at)
             ORDER BY hour`, [rid, from, to]
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

// ── Export Excel ───────────────────────────────────────────────────────────────
exports.exportExcel = async (req, res, next) => {
    try {
        const { from, to } = dateRange(req);
        const rid = req.user.restaurant_id;

        const [salesRows, itemRows, payRows] = await Promise.all([
            db.query(
                `SELECT date(paid_at) AS date, COUNT(*) AS bills,
                        SUM(subtotal) AS subtotal, SUM(tax_amount) AS tax,
                        SUM(discount_amount) AS discount, SUM(total_amount) AS total
                 FROM bills WHERE restaurant_id=$1 AND status='paid'
                   AND paid_at BETWEEN $2 AND $3
                 GROUP BY date(paid_at) ORDER BY date`,
                [rid, from, to]
            ),
            db.query(
                `SELECT bi.name, SUM(bi.quantity) AS qty, SUM(bi.line_total) AS revenue
                 FROM bill_items bi JOIN bills b ON b.id=bi.bill_id
                 WHERE b.restaurant_id=$1 AND b.status='paid' AND b.paid_at BETWEEN $2 AND $3
                 GROUP BY bi.name ORDER BY revenue DESC`,
                [rid, from, to]
            ),
            db.query(
                `SELECT method, COUNT(*) AS count, SUM(amount) AS total
                 FROM payments p JOIN bills b ON b.id=p.bill_id
                 WHERE p.restaurant_id=$1 AND b.status='paid' AND p.created_at BETWEEN $2 AND $3
                 GROUP BY method`,
                [rid, from, to]
            ),
        ]);

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(salesRows.rows), 'Daily Sales');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itemRows.rows),  'Item Sales');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payRows.rows),   'Payments');

        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        res.setHeader('Content-Disposition', `attachment; filename="report_${from}_${to}.xlsx"`);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buf);
    } catch (err) { next(err); }
};

// ── Export PDF ─────────────────────────────────────────────────────────────────
exports.exportPdf = async (req, res, next) => {
    try {
        const { from, to } = dateRange(req);
        const rid = req.user.restaurant_id;

        const summary = await db.query(
            `SELECT COUNT(*) AS bills, SUM(total_amount) AS revenue,
                    SUM(tax_amount) AS tax, SUM(discount_amount) AS discount
             FROM bills WHERE restaurant_id=$1 AND status='paid'
               AND paid_at BETWEEN $2 AND $3`,
            [rid, from, to]
        );
        const s = summary.rows[0];

        const doc = new PDFDocument({ size: 'A4', margin: 50 });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="report_${from}_${to}.pdf"`);
        doc.pipe(res);

        doc.fontSize(20).text('Sales Report', { align: 'center' });
        doc.moveDown().fontSize(12)
            .text(`Period: ${from}  to  ${to}`)
            .moveDown()
            .text(`Total Bills:     ${s.bills}`)
            .text(`Total Revenue:   ${parseFloat(s.revenue || 0).toFixed(2)}`)
            .text(`Total Tax:       ${parseFloat(s.tax || 0).toFixed(2)}`)
            .text(`Total Discounts: ${parseFloat(s.discount || 0).toFixed(2)}`);

        doc.end();
    } catch (err) { next(err); }
};
