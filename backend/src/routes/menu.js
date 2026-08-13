'use strict';

const router   = require('express').Router();
const { body } = require('express-validator');
const ctrl     = require('../controllers/menuController');
const { authenticate, authorize, authorizeOrPerm } = require('../middleware/auth');
const { cache } = require('../middleware/cache');
const { menuItemUpload } = require('../middleware/upload');

router.use(authenticate);

// ── Categories ─────────────────────────────────────────────────────────────
router.get('/categories',  cache(120), ctrl.listCategories);
router.post('/categories',
    authorizeOrPerm('menu', 'super_admin', 'admin', 'manager'),
    body('name').notEmpty().trim(),
    ctrl.createCategory
);
router.put('/categories/:id',
    authorizeOrPerm('menu', 'super_admin', 'admin', 'manager'),
    ctrl.updateCategory
);
router.delete('/categories/:id',
    authorize('super_admin', 'admin'),
    ctrl.deleteCategory
);

// ── Items ───────────────────────────────────────────────────────────────────
router.get('/popular', cache(60), ctrl.popularItems);
router.get('/',    cache(120), ctrl.listItems);
router.get('/:id', cache(120), ctrl.getItem);
router.post('/',
    authorizeOrPerm('menu', 'super_admin', 'admin', 'manager'),
    body('name').notEmpty().trim(),
    body('price').isFloat({ gt: 0 }),
    ctrl.createItem
);
router.put('/:id',
    authorizeOrPerm('menu', 'super_admin', 'admin', 'manager'),
    ctrl.updateItem
);
router.delete('/:id',
    authorize('super_admin', 'admin'),
    ctrl.deleteItem
);

// Toggle availability (reachable by cashier/service to mark sold-out)
router.patch('/:id/availability',
    authorizeOrPerm('menu', 'super_admin', 'admin', 'manager', 'cashier'),
    ctrl.toggleAvailability
);

// Upload menu item image (optional, JPEG/PNG/GIF/WEBP, max 5 MB)
router.post('/:id/image',
    authorizeOrPerm('menu', 'super_admin', 'admin', 'manager'),
    menuItemUpload.single('image'),
    ctrl.uploadItemImage
);

module.exports = router;
