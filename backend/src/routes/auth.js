'use strict';

const router     = require('express').Router();
const { body }   = require('express-validator');
const ctrl       = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

// POST /api/v1/auth/login
router.post('/login',
    body('email').optional().isEmail().normalizeEmail(),
    body('phone').optional().isMobilePhone(),
    body('password').notEmpty(),
    ctrl.login
);

// POST /api/v1/auth/pin-login  (mobile quick login)
router.post('/pin-login',
    body('restaurant_id').isUUID(),
    body('phone').notEmpty(),
    body('pin').isLength({ min: 4, max: 6 }),
    ctrl.pinLogin
);

// POST /api/v1/auth/refresh
router.post('/refresh', ctrl.refresh);

// GET /api/v1/auth/me
router.get('/me', authenticate, ctrl.me);

// POST /api/v1/auth/logout
router.post('/logout', authenticate, ctrl.logout);

// POST /api/v1/auth/change-password
router.post('/change-password', authenticate,
    body('old_password').notEmpty(),
    body('new_password').isLength({ min: 8 }),
    ctrl.changePassword
);

module.exports = router;
