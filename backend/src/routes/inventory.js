'use strict';

const router   = require('express').Router();
const { body } = require('express-validator');
const ctrl     = require('../controllers/inventoryController');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

// Report (all roles that can view inventory)
router.get('/report', ctrl.report);

// List & create
router.get('/',  ctrl.list);
router.post('/',
    authorize('super_admin', 'admin', 'manager', 'cashier'),
    body('name').notEmpty().trim().withMessage('Name is required'),
    body('quantity').isFloat({ min: 0 }).withMessage('Quantity must be a positive number'),
    ctrl.create
);

// Single entry
router.get('/:id',    ctrl.get);
router.put('/:id',    authorize('super_admin', 'admin', 'manager', 'cashier'), ctrl.update);
router.delete('/:id', authorize('super_admin', 'admin', 'manager'), ctrl.remove);

module.exports = router;
