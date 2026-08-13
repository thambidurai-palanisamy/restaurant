import { io } from 'socket.io-client';

let socket = null;

export const connectSocket = (restaurantId) => {
  if (socket?.connected) return;
  socket = io('/', { transports: ['websocket'] });
  socket.on('connect', () => {
    console.log('Socket connected:', socket.id);
    socket.emit('join', { restaurant_id: restaurantId });
  });
  socket.on('disconnect', () => console.log('Socket disconnected'));
};

export const disconnectSocket = () => {
  socket?.disconnect();
  socket = null;
};

export const getSocket = () => socket;

export const onSocketEvent = (event, handler) => {
  socket?.on(event, handler);
  return () => socket?.off(event, handler);
};
