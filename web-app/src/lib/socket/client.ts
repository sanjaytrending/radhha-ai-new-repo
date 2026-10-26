import { io, Socket } from 'socket.io-client';

const SOCKET_SERVER_URL = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL ||
  (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:4000');

let socket: Socket | null = null;
let activeToken: string | null = null;

/**
 * Resolves or initializes the Socket.IO client with JWT authentication.
 * If a new token is provided (e.g. after logout + re-login), the previous
 * socket is destroyed and a fresh one is created — preventing session fixation.
 */
export function getSocketClient(token?: string): Socket {
  // If the token changes, disconnect and destroy the existing socket connection
  if (socket && token && activeToken && activeToken !== token) {
    socket.disconnect();
    socket = null;
    activeToken = null;
  }

  // If socket already exists, return it
  if (socket) return socket;

  if (token) {
    activeToken = token;
  }

  socket = io(SOCKET_SERVER_URL, {
    auth: (cb: (data: any) => void) => {
      if (token) {
        cb({ token });
      } else {
        fetch('/api/auth/socket-token')
          .then((res) => {
            if (res.ok) {
              return res.json();
            }
            throw new Error('Fetch failed');
          })
          .then((data) => {
            activeToken = data.token;
            cb({ token: data.token });
          })
          .catch(() => {
            cb({ token: '' });
          });
      }
    },
    autoConnect: false,
    transports: ['websocket', 'polling'],
  });

  return socket;
}

/**
 * Disconnects and purges the active socket instance.
 * Must be called on logout to prevent session fixation.
 */
export function disconnectSocketClient() {
  if (socket) {
    socket.disconnect();
    socket = null;
    activeToken = null;
  }
}
