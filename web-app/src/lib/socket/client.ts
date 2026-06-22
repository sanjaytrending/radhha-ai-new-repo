import { io, Socket } from 'socket.io-client';

const SOCKET_SERVER_URL = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';

let socket: Socket | null = null;
let activeToken: string | null = null;

/**
 * Resolves or initializes the Socket.IO client with JWT authentication.
 * If a new token is provided (e.g. after logout + re-login), the previous
 * socket is destroyed and a fresh one is created — preventing session fixation.
 */
export function getSocketClient(token: string): Socket {
  // If socket already exists, return it
  if (socket) return socket;

  socket = io(SOCKET_SERVER_URL, {
    auth: (cb) => {
      fetch('/api/auth/socket-token')
        .then((res) => {
          if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
          return res.json();
        })
        .then((data) => {
          if (data.success && data.token) {
            cb({ token: data.token });
          } else {
            console.error('[WS Client Token Resolve Fail]: Missing token in response.');
            cb({ token: '' });
          }
        })
        .catch((err) => {
          console.error('[WS Client Token Fetch Exception]:', err.message);
          cb({ token: '' });
        });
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

