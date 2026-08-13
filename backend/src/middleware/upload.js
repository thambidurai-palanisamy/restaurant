'use strict';

const multer = require('multer');
const path   = require('path');
const fs     = require('fs');

const LOGOS_DIR      = path.join(__dirname, '..', '..', 'uploads', 'logos');
const MENU_ITEMS_DIR = path.join(__dirname, '..', '..', 'uploads', 'menu-items');

if (!fs.existsSync(LOGOS_DIR))      fs.mkdirSync(LOGOS_DIR,      { recursive: true });
if (!fs.existsSync(MENU_ITEMS_DIR)) fs.mkdirSync(MENU_ITEMS_DIR, { recursive: true });

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

function makeStorage(dir) {
    return multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, dir),
        filename:    (_req, file, cb) => {
            const ext = path.extname(file.originalname).toLowerCase();
            cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
        },
    });
}

function imageFilter(_req, file, cb) {
    if (ALLOWED_TYPES.includes(file.mimetype)) return cb(null, true);
    cb(Object.assign(new Error('Only JPEG, PNG, GIF, or WEBP images are allowed'), { code: 'INVALID_FILE_TYPE' }));
}

const logoUpload = multer({
    storage:    makeStorage(LOGOS_DIR),
    limits:     { fileSize: 2 * 1024 * 1024 }, // 2 MB
    fileFilter: imageFilter,
});

const menuItemUpload = multer({
    storage:    makeStorage(MENU_ITEMS_DIR),
    limits:     { fileSize: 5 * 1024 * 1024 }, // 5 MB
    fileFilter: imageFilter,
});

module.exports = { logoUpload, menuItemUpload };
