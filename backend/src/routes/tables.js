'use strict';

const router   = require('express').Router();
const { body } = require('express-validator');
const ctrl     = require('../controllers/tableController');
const { authenticate, authorize, authorizeOrPerm } = require('../middleware/auth');

router.use(authenticate);

router.get('/',    ctrl.list);
router.get('/:id', ctrl.get);
router.post('/',
    authorizeOrPerm('tables', 'super_admin', 'admin', 'manager'),
    body('table_number').notEmpty(),
    ctrl.create
);
router.put('/:id',    authorizeOrPerm('tables', 'super_admin', 'admin', 'manager'), ctrl.update);
router.delete('/:id', authorize('super_admin', 'admin'), ctrl.remove);
router.patch('/:id/status',
    body('status').isIn(['available', 'occupied', 'reserved', 'cleaning']),
    ctrl.updateStatus
);

module.exports = router;
