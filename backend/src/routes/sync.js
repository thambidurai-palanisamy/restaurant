'use strict';

const express = require('express');
const { authenticate } = require('../middleware/auth');
const { sync, delta }  = require('../controllers/syncController');

const router = express.Router();

// All sync routes require authentication
router.use(authenticate);

/**
 * POST /api/v1/sync
 * Push offline operations to server (create orders, update statuses, etc.)
 */
router.post('/', sync);

/**
 * GET /api/v1/sync/delta?since=<ISO8601>
 * Pull all changes since a timestamp (used after reconnect)
 */
router.get('/delta', delta);

module.exports = router;
