'use strict';

const router   = require('express').Router();
const { body } = require('express-validator');
const ctrl     = require('../controllers/billingController');
const { authenticate, authorize, authorizeOrPerm } = require('../middleware/auth');

router.use(authenticate);

router.get('/',      ctrl.list);
router.get('/:id',   ctrl.get);

// Create bill (can be from order or direct walk-in)
router.post('/',
    authorizeOrPerm('billing', 'super_admin', 'admin', 'manager', 'cashier'),
    body('items').isArray({ min: 1 }),
    ctrl.create
);

// Add/update items on an open bill
router.put('/:id/items', ctrl.updateItems);

// Apply discount
router.patch('/:id/discount',
    authorizeOrPerm('billing', 'super_admin', 'admin', 'manager', 'cashier'),
    body('discount_pct').optional().isFloat({ min: 0, max: 100 }),
    body('discount_amount').optional().isFloat({ min: 0 }),
    ctrl.applyDiscount
);

// Record a payment (supports multiple split payments)
router.post('/:id/payments',
    authorizeOrPerm('billing', 'super_admin', 'admin', 'manager', 'cashier'),
    body('method').isIn(['cash', 'card', 'upi', 'wallet', 'split']),
    body('amount').isFloat({ gt: 0 }),
    ctrl.addPayment
);

// Mark bill as paid / close
router.post('/:id/close', ctrl.close);

// Refund
router.post('/:id/refund',
    authorize('super_admin', 'admin', 'manager'),
    ctrl.refund
);

// Print / download receipt
router.get('/:id/receipt', ctrl.receipt);

module.exports = router;
