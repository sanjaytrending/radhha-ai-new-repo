"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerSocketHandlers = registerSocketHandlers;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const db_1 = require("./db");
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
    throw new Error('Critical Security Failure: JWT_SECRET environment variable is missing.');
}
// Maximum allowed payload size for forwarded socket events (2KB)
const MAX_PAYLOAD_BYTES = 2048;
/**
 * Validates a socket event payload against size and field allowlist.
 * Returns false if the payload is too large or contains unexpected field types.
 */
function validateSocketPayload(payload, allowedFields) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload))
        return false;
    // Enforce payload size by serializing and checking byte length
    const serialized = JSON.stringify(payload);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_PAYLOAD_BYTES) {
        return false;
    } // Only allow whitelisted field names to prevent prototype pollution / unexpected keys
    const fields = Object.keys(payload);
    // Validate that every allowed field value has a reasonable string length (max 200 chars)
    // to prevent memory exhaustion via excessively long string values.
    const MAX_FIELD_LENGTH = 200;
    return fields.every((f) => {
        if (!allowedFields.includes(f))
            return false;
        const val = payload[f];
        if (typeof val === 'string' && val.length > MAX_FIELD_LENGTH)
            return false;
        return true;
    });
}
const socketBuckets = new Map();
const MAX_TOKENS = 15;
const REFILL_RATE = 5; // 5 tokens refilled per second
/**
 * Checks rate limit for a socket. Returns false if limit is exceeded.
 */
function isSocketRateLimitAllowed(socketId) {
    const now = Date.now();
    let bucket = socketBuckets.get(socketId);
    if (!bucket) {
        bucket = { tokens: MAX_TOKENS, lastRefilled: now };
        socketBuckets.set(socketId, bucket);
    }
    // Refill tokens based on time delta
    const elapsedSeconds = (now - bucket.lastRefilled) / 1000;
    bucket.tokens = Math.min(MAX_TOKENS, bucket.tokens + elapsedSeconds * REFILL_RATE);
    bucket.lastRefilled = now;
    if (bucket.tokens >= 1) {
        bucket.tokens -= 1;
        return true;
    }
    return false;
}
function registerSocketHandlers(io) {
    io.use((socket, next) => {
        const token = socket.handshake.auth.token || socket.handshake.query.token;
        if (!token || typeof token !== 'string') {
            console.log(`[WS Connection Rejected] No authentication token provided. Socket ID: ${socket.id}`);
            return next(new Error('Authentication error: Token missing'));
        }
        try {
            // Verify the token with audience claim to prevent token reuse across services.
            // Tokens issued by the socket-token endpoint include aud: 'websocket'.
            const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET, { audience: 'websocket', algorithms: ['HS256'] });
            socket.userId = decoded.sub;
            socket.userRole = decoded.role || 'staff';
            socket.hotelId = decoded.hotel_id;
            socket.conversationId = decoded.conversation_id;
            if (!socket.hotelId) {
                console.log(`[WS Connection Rejected] Token does not contain hotel_id. Socket ID: ${socket.id}`);
                return next(new Error('Authentication error: hotel_id missing in token'));
            }
            if (socket.userRole === 'guest' && !socket.conversationId) {
                console.log(`[WS Connection Rejected] Guest token does not contain conversation_id. Socket ID: ${socket.id}`);
                return next(new Error('Authentication error: conversation_id missing in token'));
            }
            next();
        }
        catch (err) {
            console.error(`[WS Connection Rejected] Token verification failed:`, err instanceof Error ? err.message : err);
            return next(new Error('Authentication error: Invalid token'));
        }
    });
    io.on('connection', async (socket) => {
        const hotelId = socket.hotelId;
        const userRole = socket.userRole || 'staff';
        const conversationId = socket.conversationId;
        // Initialize rate limit bucket
        socketBuckets.set(socket.id, { tokens: MAX_TOKENS, lastRefilled: Date.now() });
        // Synchronously register all socket event handlers before any async execution
        // 1. Explicit room join handler with cross-tenant check
        socket.on('join_conversation', async (payload) => {
            if (!payload || !payload.conversation_id)
                return;
            // For role guest, allow ONLY socket.conversationId bound during authentication
            if (userRole === 'guest') {
                if (payload.conversation_id !== conversationId) {
                    console.warn(`[WS Guest Access Denied] Guest ${socket.userId} attempted to join unassigned conversation ${payload.conversation_id}`);
                    socket.emit('error', { message: 'Forbidden: Guest cannot join arbitrary conversation room' });
                    return;
                }
            }
            const isOwner = await (0, db_1.verifyConversationOwnership)(payload.conversation_id, hotelId);
            if (!isOwner) {
                console.warn(`[WS Cross-Tenant Block] User ${socket.userId} (hotel: ${hotelId}) attempted to join conversation ${payload.conversation_id}`);
                socket.emit('error', { message: 'Forbidden: Cross-tenant conversation access denied' });
                return;
            }
            socket.join(`conversation_${payload.conversation_id}`);
            console.log(`[WS Room Joined] Socket ${socket.id} joined conversation_${payload.conversation_id}`);
        });
        // 2. Room routing & initial connection verification
        if (userRole === 'guest') {
            const isOwner = await (0, db_1.verifyConversationOwnership)(conversationId, hotelId);
            if (!isOwner) {
                console.warn(`[WS Cross-Tenant Block] Guest ${socket.userId} attempted to access unauthorized conversation ${conversationId} for hotel ${hotelId}`);
                socket.emit('error', { message: 'Forbidden: Cross-tenant conversation access denied' });
                socket.disconnect(true);
                return;
            }
            const roomName = `conversation_${conversationId}`;
            socket.join(roomName);
            console.log(`[WS Connected] Guest ${socket.userId} joined conversation room: ${roomName}. Socket ID: ${socket.id}`);
        }
        else {
            const roomName = `hotel_room_${hotelId}`;
            socket.join(roomName);
            console.log(`[WS Connected] Staff ${socket.userId} joined hotel room: ${roomName}. Socket ID: ${socket.id}`);
            // Broadcast staff presence: online
            socket.to(roomName).emit('staff_presence_changed', {
                user_id: socket.userId,
                status: 'online',
                timestamp: new Date().toISOString()
            });
        }
        // Typing indicators forwarding
        // Payload: { conversation_id, sender_type: 'staff' | 'guest' | 'ai', is_typing: boolean }
        socket.on('typing_indicator', (payload) => {
            // 1. Rate limiting check
            if (!isSocketRateLimitAllowed(socket.id)) {
                console.warn(`[WS Rate Limit Exceeded] client ${socket.userId} on socket ${socket.id} (typing_indicator)`);
                return;
            }
            const allowedFields = ['conversation_id', 'sender_type', 'is_typing'];
            if (!validateSocketPayload(payload, allowedFields)) {
                console.warn(`[WS] Rejected oversized/malformed typing_indicator from ${socket.userId}`);
                return;
            }
            // Propagate event to both the hotel room (staff) and the conversation room (guest)
            socket.to(`hotel_room_${hotelId}`).emit('typing_indicator', payload);
            if (conversationId) {
                socket.to(`conversation_${conversationId}`).emit('typing_indicator', payload);
            }
        });
        // Delivery & Read receipts forwarding
        // Payload: { conversation_id, message_id, delivery_status: 'delivered' | 'read' }
        socket.on('delivery_receipt', (payload) => {
            // 1. Rate limiting check
            if (!isSocketRateLimitAllowed(socket.id)) {
                console.warn(`[WS Rate Limit Exceeded] client ${socket.userId} on socket ${socket.id} (delivery_receipt)`);
                return;
            }
            const allowedFields = ['conversation_id', 'message_id', 'delivery_status'];
            if (!validateSocketPayload(payload, allowedFields)) {
                console.warn(`[WS] Rejected oversized/malformed delivery_receipt from ${socket.userId}`);
                return;
            }
            // Propagate event to both the hotel room (staff) and the conversation room (guest)
            socket.to(`hotel_room_${hotelId}`).emit('delivery_receipt', payload);
            if (conversationId) {
                socket.to(`conversation_${conversationId}`).emit('delivery_receipt', payload);
            }
        });
        socket.on('disconnect', () => {
            console.log(`[WS Disconnected] User ${socket.userId} disconnected. Socket ID: ${socket.id}`);
            // Clean up rate limiting bucket to prevent memory leak
            socketBuckets.delete(socket.id);
            // Broadcast staff presence: offline
            if (userRole !== 'guest') {
                const roomName = `hotel_room_${hotelId}`;
                socket.to(roomName).emit('staff_presence_changed', {
                    user_id: socket.userId,
                    status: 'offline',
                    timestamp: new Date().toISOString()
                });
            }
        });
    });
}
