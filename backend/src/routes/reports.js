'use strict';

const router = require('express').Router();
const ctrl   = require('../controllers/reportController');
const { authenticate, authorize } = require('../middleware/auth');

// All report routes require authentication
router.use(authenticate);

// Dashboard stats — all authenticated roles can see this (including service)
router.get('/dashboard',    ctrl.dashboard);

// Detailed reports — managers/cashiers+ only
const reportRoles = authorize('super_admin', 'admin', 'manager', 'cashier');
router.get('/sales',        reportRoles, ctrl.sales);
router.get('/items',        reportRoles, ctrl.itemWise);
router.get('/payments',     reportRoles, ctrl.paymentMethods);
router.get('/tax',          reportRoles, ctrl.taxReport);
router.get('/staff',        reportRoles, ctrl.staffPerformance);
router.get('/hourly',       reportRoles, ctrl.hourlySales);

// Exports
router.get('/export/pdf',   reportRoles, ctrl.exportPdf);
router.get('/export/excel', reportRoles, ctrl.exportExcel);

module.exports = router;
