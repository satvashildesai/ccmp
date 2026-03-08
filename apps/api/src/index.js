"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("express-async-errors"); // MUST BE ABSOLUTE FIRST IMPORT
const http_1 = __importDefault(require("http"));
const redis_1 = require("redis");
const socket_io_1 = require("socket.io");
const redis_adapter_1 = require("@socket.io/redis-adapter");
const app_1 = require("./app");
const logger_1 = require("./lib/logger");
const PORT = parseInt(process.env.API_PORT || '4000', 10);
async function main() {
    const app = (0, app_1.buildApp)();
    const httpServer = http_1.default.createServer(app);
    // ── Redis clients for Socket.IO adapter ────────────────────────────────
    const pubClient = (0, redis_1.createClient)({ url: process.env.REDIS_URL });
    const subClient = pubClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    // ── Socket.IO ───────────────────────────────────────────────────────────
    const io = new socket_io_1.Server(httpServer, {
        cors: { origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'], methods: ['GET', 'POST'] },
        adapter: (0, redis_adapter_1.createAdapter)(pubClient, subClient),
    });
    // Socket.IO auth middleware (Week 10 adds full implementation)
    io.use((_socket, next) => next());
    // Export io for use in other modules
    global.__io = io;
    // Real-time Bridge handlers
    const { startRealtimeBridge } = await import('./realtime/bridge');
    io.on('connection', (socket) => {
        // Agent joins their personal room on connect
        socket.on('agent:join', (agentId) => {
            socket.join(`agent:${agentId}`);
        });
        socket.on('case:watch', (caseId) => {
            socket.join(`case:${caseId}`);
        });
        socket.on('supervisor:join', () => {
            socket.join('supervisors');
        });
    });
    // Initialize bridge after HTTP server starts
    startRealtimeBridge(io).catch((err) => logger_1.logger.error({ err }, 'Bridge failed to start'));
    // ── Start server ─────────────────────────────────────────────────────────
    httpServer.listen(PORT, () => {
        logger_1.logger.info({ port: PORT }, '🚀 CCMP API started');
    });
    // ── Graceful shutdown ─────────────────────────────────────────────────────
    const shutdown = (signal) => {
        logger_1.logger.info({ signal }, 'Shutdown signal received');
        httpServer.close(async () => {
            logger_1.logger.info('HTTP server closed');
            await pubClient.quit();
            await subClient.quit();
            process.exit(0);
        });
        // Force exit after 30s
        setTimeout(() => process.exit(1), 30_000).unref();
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    return { app, httpServer, io };
}
main().catch((err) => {
    logger_1.logger.error({ err }, 'Failed to start server');
    process.exit(1);
});
