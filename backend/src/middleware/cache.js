'use strict';

/**
 * In-memory response cache middleware.
 *
 * Caches GET responses per (restaurant_id, url) with a configurable TTL.
 * Automatically invalidated when any write to the same scope occurs via
 * invalidateCache(restaurantId, prefix).
 *
 * Usage in routes:
 *   router.get('/menu', cache(60), menuController.list);
 *
 * Usage to invalidate from a controller after a write:
 *   const { invalidateCache } = require('../middleware/cache');
 *   invalidateCache(req.user.restaurant_id, '/api/v1/menu');
 */

const logger = require('../config/logger');

// Map<key, { data, expiresAt }>
const _store = new Map();
const MAX_ENTRIES = 2000; // safety cap to prevent unbounded memory growth

/**
 * Evict oldest N entries when the store is full.
 */
function evictOldest(count = 100) {
    const keys = [..._store.keys()];
    for (let i = 0; i < Math.min(count, keys.length); i++) {
        _store.delete(keys[i]);
    }
}

/**
 * Build the cache key for a request.
 * Scoped to restaurant so cross-tenant leakage is impossible.
 */
function buildKey(req) {
    const rid = req.user?.restaurant_id || 'public';
    return `${rid}::${req.originalUrl}`;
}

/**
 * Middleware factory.
 * @param {number} ttlSeconds  How long to cache the response (default 60 s).
 */
function cache(ttlSeconds = 60) {
    return (req, res, next) => {
        // Only cache authenticated GET requests
        if (req.method !== 'GET' || !req.user) return next();

        const key = buildKey(req);
        const hit = _store.get(key);

        if (hit && hit.expiresAt > Date.now()) {
            res.setHeader('X-Cache', 'HIT');
            return res.json(hit.data);
        }

        // Patch res.json to capture the response
        const originalJson = res.json.bind(res);
        res.json = (body) => {
            if (res.statusCode === 200) {
                if (_store.size >= MAX_ENTRIES) evictOldest();
                _store.set(key, { data: body, expiresAt: Date.now() + ttlSeconds * 1000 });
            }
            res.setHeader('X-Cache', 'MISS');
            return originalJson(body);
        };

        next();
    };
}

/**
 * Invalidate all cached keys for a restaurant that start with a given URL prefix.
 * Call this after any write operation that modifies the cached resource.
 *
 * @param {string} restaurantId
 * @param {string} urlPrefix   e.g. '/api/v1/menu'
 */
function invalidateCache(restaurantId, urlPrefix) {
    const scope = `${restaurantId}::`;
    for (const key of _store.keys()) {
        if (key.startsWith(scope) && key.includes(urlPrefix)) {
            _store.delete(key);
        }
    }
    logger.debug(`Cache invalidated for restaurant ${restaurantId} prefix ${urlPrefix}`);
}

/**
 * Flush the entire cache (e.g. on restart or admin command).
 */
function flushCache() {
    _store.clear();
    logger.info('Cache flushed');
}

module.exports = { cache, invalidateCache, flushCache };
