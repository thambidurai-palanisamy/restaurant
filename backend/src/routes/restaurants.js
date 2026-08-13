'use strict';

const router   = require('express').Router();
const { body } = require('express-validator');
const ctrl     = require('../controllers/restaurantController');
const { authenticate, authorize } = require('../middleware/auth');
const { logoUpload } = require('../middleware/upload');

router.use(authenticate);

// List & create
router.get('/',    authorize('super_admin'), ctrl.list);
router.post('/',   authorize('super_admin'),
    logoUpload.single('logo'),
    body('name').notEmpty().trim(),
    body('email').isEmail().normalizeEmail(),
    ctrl.create
);

// Individual restaurant
router.get('/:id',    ctrl.get);
router.put('/:id',    authorize('super_admin', 'admin'), logoUpload.single('logo'), ctrl.update);
router.delete('/:id', authorize('super_admin'), ctrl.remove);
router.delete('/:id/hard', authorize('super_admin'), ctrl.hardDelete);

// Subscription renewal
router.post('/:id/renew',
    authorize('super_admin'),
    body('sub_expires').notEmpty(),
    ctrl.renewSubscription
);

// Reset restaurant admin password
router.post('/:id/reset-password',
    authorize('super_admin'),
    body('new_password').isLength({ min: 8 }),
    ctrl.resetAdminPassword
);

// Settings
router.get('/:id/settings', ctrl.getSettings);
router.put('/:id/settings', authorize('super_admin', 'admin'), ctrl.updateSettings);

module.exports = router;

