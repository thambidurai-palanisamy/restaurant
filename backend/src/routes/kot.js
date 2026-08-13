'use strict';

const router   = require('express').Router();
const { body } = require('express-validator');
const ctrl     = require('../controllers/kotController');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

// Send KOT for an order
router.post('/',
    authorize('super_admin', 'admin', 'manager', 'cashier', 'service'),
    body('order_id').isUUID(),
    ctrl.sendKot
);

// Mark KOT as printed
router.patch('/:id/printed', ctrl.markPrinted);

// List KOTs (kitchen display)
router.get('/', ctrl.list);

module.exports = router;
