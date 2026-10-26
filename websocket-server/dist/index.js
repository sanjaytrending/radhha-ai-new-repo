"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_1 = require("http");
const socket_io_1 = require("socket.io");
const redis_adapter_1 = require("@socket.io/redis-adapter");
const ioredis_1 = require("ioredis");
require("dotenv/config");
const cors_1 = __importDefault(require("cors"));
const socket_handlers_1 = require("./socket-handlers");
const app = (0, express_1.default)();
const httpServer = (0, http_1.createServer)(app);
const isProd = process.env.NODE_ENV === 'production';
if (isProd) {
    if (!process.env.ALLOWED_ORIGINS || process.env.ALLOWED_ORIGINS.includes('localhost')) {
        throw new Error('[CRITICAL CONFIG ERROR] ALLOWED_ORIGINS must be explicitly configured without localhost in production.');
    }
    if (!process.env.REDIS_URL) {
        throw new Error('[CRITICAL CONFIG ERROR] REDIS_URL is required for WebSocket server in production.');
    }
    if (!process.env.DATABASE_URL) {
        throw new Error('[CRITICAL CONFIG ERROR] DATABASE_URL is required for WebSocket server in production.');
    }
}
// Configure CORS — fallback to localhost only in development mode.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);
app.use((0, cors_1.default)({
    origin: allowedOrigins,
    methods: ['GET', 'POST'],
    credentials: true
}));
app.use(express_1.default.json());
// Initialize Socket.IO with CORS settings
const io = new socket_io_1.Server(httpServer, {
    cors: {
        origin: allowedOrigins,
        methods: ['GET', 'POST'],
        credentials: true
    }
});
// Redis adapter for multi-instance horizontal scaling
// When REDIS_URL is set, enables pub/sub across multiple Socket.IO server replicas.
// This allows any replica to broadcast events to all connected clients regardless
// of which replica they are connected to.
const REDIS_URL = process.env.REDIS_URL;
if (REDIS_URL) {
    try {
        // Shared retryStrategy: capped exponential backoff, 50 attempts ≈ ~4 min coverage
        const redisRetryStrategy = (times) => {
            if (times > 50) {
                console.error(`[WebSocket Server] Redis retryStrategy exhausted after ${times} attempts`);
                return null;
            }
            const delay = Math.min(times * 200, 5000);
            if (times % 10 === 0) {
                console.warn(`[WebSocket Server] Redis reconnection attempt ${times}, next delay: ${delay}ms`);
            }
            return delay;
        };
        const pubClient = new ioredis_1.Redis(REDIS_URL, {
            maxRetriesPerRequest: 1,
            retryStrategy: redisRetryStrategy,
            lazyConnect: false,
        });
        // Subscriber client MUST have maxRetriesPerRequest: null per socket.io-redis-adapter docs
        // to avoid MaxRetriesPerRequestError on blocking subscribe operations
        const subClient = new ioredis_1.Redis(REDIS_URL, {
            maxRetriesPerRequest: null,
            retryStrategy: redisRetryStrategy,
            lazyConnect: false,
        });
        // Attach error handlers BEFORE use. ioredis emits 'error' asynchronously;
        // without a listener the EventEmitter throws uncaughtException and takes the
        // whole Socket.IO server down on any Redis connection drop. ioredis retries
        // and reconnects on its own, so we just log and let it recover.
        pubClient.on('error', (err) => {
            console.error('[WebSocket Server] Redis pubClient error:', err?.message || err);
        });
        subClient.on('error', (err) => {
            console.error('[WebSocket Server] Redis subClient error:', err?.message || err);
        });
        // Log recovery events for operational visibility
        pubClient.on('ready', () => {
            console.log('[WebSocket Server] Redis pubClient ready');
        });
        subClient.on('ready', () => {
            console.log('[WebSocket Server] Redis subClient ready');
        });
        pubClient.on('reconnecting', () => {
            console.log('[WebSocket Server] Redis pubClient reconnecting...');
        });
        subClient.on('reconnecting', () => {
            console.log('[WebSocket Server] Redis subClient reconnecting...');
        });
        io.adapter((0, redis_adapter_1.createAdapter)(pubClient, subClient));
        console.log('[WebSocket Server] Redis adapter enabled for multi-instance scaling.');
    }
    catch (err) {
        // If Redis is completely unreachable at startup, fall back to single-instance
        // mode rather than crashing. The server can still function for clients
        // connected to this specific replica.
        console.error('[WebSocket Server] Redis adapter setup failed — falling back to single-instance mode:', err instanceof Error ? err.message : err);
    }
}
else {
    console.log('[WebSocket Server] Running in single-instance mode. Set REDIS_URL for horizontal scaling.');
}
// Configure Shared Secret for API event relay
const RELAY_SECRET = process.env.RELAY_SECRET;
const isPlaceholderRelay = !RELAY_SECRET || ['placeholder', 'changeme', 'generate_me', 'your_secret'].some(p => RELAY_SECRET.toLowerCase().includes(p));
if (isPlaceholderRelay && (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1')) {
    throw new Error('Critical Security Failure: RELAY_SECRET environment variable is missing or set to a placeholder string.');
}
// Secure relay endpoint for serverless API routes to dispatch WebSocket events
app.post('/api/relay', (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized: Missing bearer token' });
    }
    const token = authHeader.substring(7);
    if (token !== RELAY_SECRET) {
        return res.status(403).json({ error: 'Forbidden: Invalid bearer token' });
    }
    const { hotel_id, event_type, payload } = req.body;
    if (!hotel_id || !event_type || !payload) {
        return res.status(400).json({ error: 'Bad Request: hotel_id, event_type, and payload are required' });
    }
    const roomName = `hotel_room_${hotel_id}`;
    console.log(`[Relay Event] Relaying '${event_type}' to room: ${roomName}`);
    io.to(roomName).emit(event_type, payload);
    // Dual broadcast conversation events to isolated guest rooms
    if (payload && payload.conversation_id) {
        const guestRoomName = `conversation_${payload.conversation_id}`;
        console.log(`[Relay Event] Relaying '${event_type}' to guest room: ${guestRoomName}`);
        io.to(guestRoomName).emit(event_type, payload);
    }
    return res.status(200).json({ success: true, message: `Event '${event_type}' relayed successfully` });
});
// Register Socket connection handlers
(0, socket_handlers_1.registerSocketHandlers)(io);
// Basic health check exposing connection and room statistics for the Next.js observability metrics
app.get('/health', (req, res) => {
    res.status(200).json({
        status: 'OK',
        uptime: process.uptime(),
        clientsCount: io.sockets.sockets.size,
        roomsCount: io.sockets.adapter.rooms.size
    });
});
const PORT = process.env.PORT || 4000;
httpServer.listen(PORT, () => {
    console.log(`[WebSocket Server] Running on port ${PORT}`);
});
const shutdown = () => {
    console.log('[WebSocket Server] Shutting down gracefully...');
    io.close(() => {
        console.log('[WebSocket Server] Socket.IO server closed.');
        httpServer.close(() => {
            console.log('[WebSocket Server] HTTP server closed.');
            process.exit(0);
        });
    });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
