'use strict';

const logger = require('../config/logger');

const errorHandler = (err, req, res, _next) => {
    logger.error({
        message: err.message,
        stack:   err.stack,
        path:    req.path,
        method:  req.method,
        user:    req.user ? req.user.id : 'anonymous',
    });

    const status = err.status || err.statusCode || 500;
    const body   = {
        error:   err.message || 'Internal server error',
    };

    if (process.env.NODE_ENV !== 'production') {
        body.stack = err.stack;
    }

    res.status(status).json(body);
};

module.exports = errorHandler;
