'use strict';

const router   = require('express').Router();
const { body } = require('express-validator');
const ctrl     = require('../controllers/authController');
const { authenticate, authorize } = require('../middleware/auth');

// All user routes require authentication
router.use(authenticate);

// GET /api/v1/users  – admins/managers see their restaurant's users
router.get('/', authorize('super_admin', 'admin', 'manager'), ctrl.listUsers);

// POST /api/v1/users
router.post('/',
    authorize('super_admin', 'admin'),
    body('name').notEmpty().trim(),
    body('email').optional({ checkFalsy: true }).isEmail().normalizeEmail(),
    body('phone').optional({ checkFalsy: true }).isMobilePhone(),
    body('password').isLength({ min: 8 }),
    body('role').isIn(['admin', 'manager', 'cashier', 'service']),
    ctrl.createUser
);

// GET /api/v1/users/:id
router.get('/:id', ctrl.getUser);

// PUT /api/v1/users/:id
router.put('/:id',
    authorize('super_admin', 'admin'),
    body('name').optional().trim(),
    body('role').optional().isIn(['admin', 'manager', 'cashier', 'service']),
    ctrl.updateUser
);

// DELETE /api/v1/users/:id   (soft deactivate)
router.delete('/:id', authorize('super_admin', 'admin'), ctrl.deleteUser);

// POST /api/v1/users/:id/push-token  (register FCM/APNs token)
router.post('/:id/push-token', ctrl.registerPushToken);

module.exports = router;
