'use strict';

require('dotenv').config();
const path         = require('path');
const express      = require('express');
const http         = require('http');
const { Server }   = require('socket.io');
const cors         = require('cors');
const helmet       = require('helmet');
const compression  = require('compression');
const morgan       = require('morgan');
const rateLimit    = require('express-rate-limit');

const db           = require('./src/config/database');
const logger       = require('./src/config/logger');
const socketHandler = require('./src/sockets/socketHandler');
const errorHandler = require('./src/middleware/errorHandler');

// ── Routes ─────────────────────────────────────────────────────────────────
const authRoutes        = require('./src/routes/auth');
const restaurantRoutes  = require('./src/routes/restaurants');
const userRoutes        = require('./src/routes/users');
const menuRoutes        = require('./src/routes/menu');
const tableRoutes       = require('./src/routes/tables');
const orderRoutes       = require('./src/routes/orders');
const billingRoutes     = require('./src/routes/billing');
const reportRoutes      = require('./src/routes/reports');
const kotRoutes         = require('./src/routes/kot');
const inventoryRoutes   = require('./src/routes/inventory');
const adminRoutes       = require('./src/routes/admin');
const syncRoutes        = require('./src/routes/sync');

const app    = express();
const server = http.createServer(app);

// ── Socket.io ───────────────────────────────────────────────────────────────
const io = new Server(server, {
    cors: { origin: process.env.FRONTEND_URL || '*', methods: ['GET', 'POST'] }
});
socketHandler(io);
app.set('io', io);   // make io accessible in controllers

// ── Global middleware ────────────────────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(compression());
app.use(cors({
    origin: process.env.FRONTEND_URL || '*',
    credentials: true
}));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('combined', { stream: { write: msg => logger.info(msg.trim()) } }));

// ── Static files (logo uploads) ──────────────────────────────────────────────
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ── Rate limiter ─────────────────────────────────────────────────────────────
const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: parseInt(process.env.MAX_REQUEST_PER_MIN, 10) || 100,
    message: { error: 'Too many requests, please try again later.' }
});
app.use('/api/', limiter);

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/v1/auth',        authRoutes);
app.use('/api/v1/admin',       adminRoutes);
app.use('/api/v1/restaurants', restaurantRoutes);
app.use('/api/v1/users',       userRoutes);
app.use('/api/v1/menu',        menuRoutes);
app.use('/api/v1/tables',      tableRoutes);
app.use('/api/v1/orders',      orderRoutes);
app.use('/api/v1/billing',     billingRoutes);
app.use('/api/v1/reports',     reportRoutes);
app.use('/api/v1/kot',         kotRoutes);
app.use('/api/v1/inventory',   inventoryRoutes);
app.use('/api/v1/sync',        syncRoutes);

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok', ts: new Date(), mode: db.isMemDb ? 'demo' : 'live' }));

// ── Cache flush (admin only) ──────────────────────────────────────────────────
app.post('/api/v1/cache/flush', require('./src/middleware/auth').authenticate, require('./src/middleware/auth').authorize('super_admin'), (_req, res) => {
    require('./src/middleware/cache').flushCache();
    res.json({ message: 'Cache flushed' });
});

// ── 404 handler ───────────────────────────────────────────────────────────────
app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));

// ── Global error handler ──────────────────────────────────────────────────────
app.use(errorHandler);

// ── Start server ──────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
db.connect()
    .then(() => {
        logger.info('Database connected');
        server.listen(PORT, () => logger.info(`Server listening on port ${PORT}`));
    })
    .catch(err => {
        logger.error('Failed to connect to database:', err);
        process.exit(1);
    });

module.exports = { app, server };
