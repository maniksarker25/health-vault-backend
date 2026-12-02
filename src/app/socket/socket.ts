/* eslint-disable no-console */
import { Server as HTTPServer } from 'http';
import { Server as IOServer } from 'socket.io';
import config from '../config';
import { verifyAccessToken } from '../middlewares/auth';
import { User } from '../modules/user/user.model';

let io: IOServer | undefined;

/**
 * Rooms:
 *  - `<userId>`  : every socket of a user (User._id)
 *  - `role:<ROLE>`: every socket of a role (e.g. role:ADMIN)
 */
export const userRoom = (userId: string) => String(userId);
export const roleRoom = (role: string) => `role:${role}`;

const initializeSocket = (server: HTTPServer) => {
  if (io) return io;
  io = new IOServer(server, {
    pingTimeout: 60000,
    cors: { origin: config.cors_origins, credentials: true },
  });

  // authenticate every connection before it is accepted
  io.use(async (socket, next) => {
    try {
      const raw =
        (socket.handshake.auth?.token as string) ||
        (socket.handshake.query?.token as string) ||
        socket.handshake.headers.authorization;
      if (!raw) return next(new Error('Unauthorized'));
      const token = raw.startsWith('Bearer ') ? raw.slice(7) : raw;
      const decoded = verifyAccessToken(token);
      const user = await User.findById(decoded.id).select('role isBlocked').lean();
      if (!user || user.isBlocked) return next(new Error('Unauthorized'));
      socket.data.userId = String(user._id);
      socket.data.role = user.role;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const { userId, role } = socket.data;
    socket.join(userRoom(userId));
    socket.join(roleRoom(role));
    socket.on('disconnect', () => undefined);
  });

  return io;
};

/** returns the socket server, or undefined when it is not running (cron, tests) */
const getIO = () => io;

export { getIO, initializeSocket };
