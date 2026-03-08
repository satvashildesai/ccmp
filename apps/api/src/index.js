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
const app_js_1 = require("./app.js");
const logger_js_1 = require("./lib/logger.js");
const esl_adapter_js_1 = require("./modules/telephony/esl.adapter.js");
const telephony_router_js_1 = require("./modules/telephony/telephony.router.js");
const PORT = parseInt(process.env.API_PORT || '4000', 10);
async function main() {
    const app = (0, app_js_1.buildApp)();
    // ── Telephony ─────────────────────────────────────────────────────────
    app.use('/api/v1/telephony', telephony_router_js_1.telephonyRouter);
    const eslAdapter = new esl_adapter_js_1.EslAdapter();
    (0, telephony_router_js_1.setActiveEslAdapter)(eslAdapter);
    eslAdapter.connect().catch((err) => logger_js_1.logger.error({ err }, 'ESL initial connect failed'));
    const httpServer = http_1.default.createServer(app);
    // ── Redis clients for Socket.IO adapter ──────────────────────────────
    const pubClient = (0, redis_1.createClient)({ url: process.env.REDIS_URL });
    const subClient = pubClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    // ── Socket.IO ─────────────────────────────────────────────────────────
    const io = new socket_io_1.Server(httpServer, {
        cors: {
            origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
            methods: ['GET', 'POST'],
        },
        adapter: (0, redis_adapter_1.createAdapter)(pubClient, subClient),
    });
    // Socket.IO auth middleware (Week 10 adds full implementation)
    io.use((_socket, next) => next());
    // Export io for use in other modules
    global.__io = io;
    // Real-time Bridge handlers
    const { startRealtimeBridge } = await import('./realtime/bridge.js');
    io.on('connection', (socket) => {
        socket.on('agent:join', (agentId) => socket.join(`agent:${agentId}`));
        socket.on('case:watch', (caseId) => socket.join(`case:${caseId}`));
        socket.on('supervisor:join', () => socket.join('supervisors'));
    });
    // Initialize bridge after HTTP server starts
    startRealtimeBridge(io).catch((err) => logger_js_1.logger.error({ err }, 'Bridge failed to start'));
    // ── Start server ──────────────────────────────────────────────────────
    httpServer.listen(PORT, () => {
        logger_js_1.logger.info({ port: PORT }, '🚀 CCMP API started');
    });
    // ── Graceful shutdown ─────────────────────────────────────────────────
    const shutdown = (signal) => {
        logger_js_1.logger.info({ signal }, 'Shutdown signal received');
        httpServer.close(async () => {
            logger_js_1.logger.info('HTTP server closed');
            await pubClient.quit();
            await subClient.quit();
            process.exit(0);
        });
        setTimeout(() => process.exit(1), 30_000).unref();
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    return { app, httpServer, io };
}
main().catch((err) => {
    logger_js_1.logger.error({ err }, 'Failed to start server');
    process.exit(1);
});
