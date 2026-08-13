'use strict';

const db = require('../config/database');

exports.list = async (req, res, next) => {
    try {
        const rid = req.user.restaurant_id;
        const r = await db.query(
            `SELECT * FROM restaurant_tables WHERE restaurant_id=$1 ORDER BY table_number`, [rid]
        );
        res.json(r.rows);
    } catch (err) { next(err); }
};

exports.get = async (req, res, next) => {
    try {
        const r = await db.query(
            `SELECT * FROM restaurant_tables WHERE id=$1 AND restaurant_id=$2`,
            [req.params.id, req.user.restaurant_id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Table not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

exports.create = async (req, res, next) => {
    try {
        const { table_number, floor, capacity } = req.body;
        const rid = req.user.restaurant_id;
        const r = await db.query(
            `INSERT INTO restaurant_tables (restaurant_id, table_number, floor, capacity)
             VALUES ($1,$2,$3,$4) RETURNING *`,
            [rid, table_number, floor || 'Ground', capacity || 4]
        );
        res.status(201).json(r.rows[0]);
    } catch (err) {
        if (err.code === '23505') return res.status(409).json({ error: 'Table number already exists' });
        next(err);
    }
};

exports.update = async (req, res, next) => {
    try {
        const { table_number, floor, capacity } = req.body;
        const r = await db.query(
            `UPDATE restaurant_tables SET
                table_number = COALESCE($1, table_number),
                floor        = COALESCE($2, floor),
                capacity     = COALESCE($3, capacity)
             WHERE id=$4 AND restaurant_id=$5 RETURNING *`,
            [table_number, floor, capacity, req.params.id, req.user.restaurant_id]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Table not found' });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};

exports.remove = async (req, res, next) => {
    try {
        await db.query(
            'DELETE FROM restaurant_tables WHERE id=$1 AND restaurant_id=$2',
            [req.params.id, req.user.restaurant_id]
        );
        res.json({ message: 'Table removed' });
    } catch (err) { next(err); }
};

exports.updateStatus = async (req, res, next) => {
    try {
        const { status } = req.body;
        const rid = req.user.restaurant_id;
        const r = await db.query(
            `UPDATE restaurant_tables SET status=$1 WHERE id=$2 AND restaurant_id=$3 RETURNING *`,
            [status, req.params.id, rid]
        );
        if (!r.rows.length) return res.status(404).json({ error: 'Table not found' });
        req.app.get('io').to(`restaurant_${rid}`).emit('table:status', { id: req.params.id, status });
        res.json(r.rows[0]);
    } catch (err) { next(err); }
};
