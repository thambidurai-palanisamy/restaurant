'use strict';

const logger = require('../config/logger');

/**
 * Socket.io handler – manages real-time rooms and events.
 * Each authenticated socket joins room "restaurant_<id>" so events
 * are scoped per restaurant.
 *
 * Event catalogue
 * ──────────────────────────────────────────────────────────────────
 * Client → Server
 *   join                 { restaurant_id }          join restaurant room
 *   order:ready          { order_id, restaurant_id } kitchen marks order ready
 *   bill:request         { table_id, restaurant_id } service requests bill
 *   table:status         { table_id, status, restaurant_id } optimistic table update
 *
 * Server → Client  (broadcast to restaurant room)
 *   order:created        { id }
 *   order:status         { id, status, version }
 *   order:cancelled      { id }
 *   order:ready          { order_id }
 *   bill:request         { table_id }
 *   menu:updated         <menu item object>
 *   table:status         { table_id, status }
 *   inventory:updated    { id, quantity }
 *   sync:applied         { user_id, ops }   after a successful batch sync push
 */
module.exports = (io) => {
    io.on('connection', (socket) => {
        logger.debug('Socket connected:', socket.id);

        // Client must emit 'join' immediately after connecting with { restaurant_id }
        socket.on('join', ({ restaurant_id }) => {
            if (!restaurant_id) return;
            socket.join(`restaurant_${restaurant_id}`);
            socket.data.restaurant_id = restaurant_id;
            logger.debug(`Socket ${socket.id} joined restaurant_${restaurant_id}`);
        });

        // Kitchen display: acknowledge order ready
        socket.on('order:ready', ({ order_id, restaurant_id }) => {
            io.to(`restaurant_${restaurant_id}`).emit('order:ready', { order_id });
        });

        // Service staff: request bill
        socket.on('bill:request', ({ table_id, restaurant_id }) => {
            io.to(`restaurant_${restaurant_id}`).emit('bill:request', { table_id });
        });

        // Optimistic table status update (client broadcasts immediately, server confirms)
        socket.on('table:status', ({ table_id, status, restaurant_id }) => {
            if (!table_id || !status || !restaurant_id) return;
            // Broadcast to all other sockets in the same restaurant room
            socket.to(`restaurant_${restaurant_id}`).emit('table:status', { table_id, status });
        });

        socket.on('disconnect', () => {
            logger.debug('Socket disconnected:', socket.id);
        });
    });
};
