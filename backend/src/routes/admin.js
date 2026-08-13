'use strict';

const router = require('express').Router();
const ctrl   = require('../controllers/adminController');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);
router.use(authorize('super_admin'));

// GET /api/v1/admin/dashboard
router.get('/dashboard', ctrl.getDashboardStats);

module.exports = router;
