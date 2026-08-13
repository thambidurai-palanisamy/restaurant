'use strict';

const router   = require('express').Router();
const { body } = require('express-validator');
const ctrl     = require('../controllers/orderController');
const { authenticate, authorize, authorizeOrPerm } = require('../middleware/auth');

router.use(authenticate);

// Orders that are ready/served and not yet billed — for billing page
router.get('/ready-for-billing', ctrl.readyForBilling);

router.get('/',      ctrl.list);     // filtered by status, date, table
router.get('/:id',   ctrl.get);

router.post('/',
    authorizeOrPerm('orders', 'super_admin', 'admin', 'manager', 'cashier', 'service'),
    body('table_id').optional().isUUID(),
    body('items').isArray({ min: 1 }),
    ctrl.create
);

router.put('/:id',
    authorizeOrPerm('orders', 'super_admin', 'admin', 'manager', 'cashier', 'service'),
    ctrl.update
);

// Update single item served status
router.patch('/:id/items/:itemId/serve',
    authorizeOrPerm('orders', 'super_admin', 'admin', 'manager', 'service'),
    ctrl.markItemServed
);

router.patch('/:id/status',
    authorizeOrPerm('orders', 'super_admin', 'admin', 'manager', 'cashier', 'service'),
    body('status').isIn(['pending', 'in_progress', 'ready', 'served', 'cancelled']),
    ctrl.updateStatus
);

router.delete('/:id',
    authorize('super_admin', 'admin', 'manager'),
    ctrl.cancel
);

module.exports = router;
