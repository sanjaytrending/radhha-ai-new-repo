"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_1 = require("http");
const socket_io_1 = require("socket.io");
require("dotenv/config");
const cors_1 = __importDefault(require("cors"));
const socket_handlers_1 = require("./socket-handlers");
const app = (0, express_1.default)();
const httpServer = (0, http_1.createServer)(app);
// Configure CORS
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '*').split(',');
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
// Configure Shared Secret for API event relay
const RELAY_SECRET = process.env.RELAY_SECRET;
if (!RELAY_SECRET) {
    throw new Error('Critical Security Failure: RELAY_SECRET environment variable is missing.');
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
