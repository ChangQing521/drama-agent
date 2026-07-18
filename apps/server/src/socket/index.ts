import { Server } from 'socket.io';
import { Server as HttpServer } from 'http';
import { type AppConfig, isAllowedOrigin } from '../config/AppConfig';

export function createSocketServer(httpServer: HttpServer, config: AppConfig): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => callback(null, isAllowedOrigin(origin, config)),
      methods: ['GET', 'POST'],
    },
  });

  io.on('connection', (socket) => {
    console.log(`[Socket] Client connected: ${socket.id}`);
    socket.on('disconnect', () => {
      console.log(`[Socket] Client disconnected: ${socket.id}`);
    });
  });

  return io;
}
