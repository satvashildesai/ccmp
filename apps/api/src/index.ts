import 'express-async-errors'; // MUST BE ABSOLUTE FIRST IMPORT
import http from 'http';
import { createClient } from 'redis';
import { Server as SocketIOServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { buildApp } from './app';
import { logger } from './lib/logger';
import { slaRouter } from './modules/sla/sla.router';

const PORT = parseInt(process.env.API_PORT || '4000', 10);

async function main() {
  const app = buildApp();
  const httpServer = http.createServer(app);

  // ── Redis clients for Socket.IO adapter ────────────────────────────────
  const pubClient = createClient({ url: process.env.REDIS_URL });
  const subClient = pubClient.duplicate();
  await Promise.all([pubClient.connect(), subClient.connect()]);

  // ── Socket.IO ───────────────────────────────────────────────────────────
  const io = new SocketIOServer(httpServer, {
    cors: { origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'], methods: ['GET', 'POST'] },
    adapter: createAdapter(pubClient, subClient),
  });

  // Socket.IO auth middleware (Week 10 adds full implementation)
  io.use((_socket, next) => next());

  // Export io for use in other modules
  (global as any).__io = io;

  // Real-time Bridge handlers
  const { startRealtimeBridge } = await import('./realtime/bridge');
  
  io.on('connection', (socket) => {
    // Agent joins their personal room on connect
    socket.on('agent:join', (agentId: string) => {
      socket.join(`agent:${agentId}`);
    });
    socket.on('case:watch', (caseId: string) => {
      socket.join(`case:${caseId}`);
    });
    socket.on('supervisor:join', () => {
      socket.join('supervisors');
    });
  });

  // Initialize bridge after HTTP server starts
  startRealtimeBridge(io).catch((err) => logger.error({ err }, 'Bridge failed to start'));

  // ── Start server ─────────────────────────────────────────────────────────
  httpServer.listen(PORT, () => {
    logger.info({ port: PORT }, '🚀 CCMP API started');
  });

  // ── Graceful shutdown ─────────────────────────────────────────────────────
  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Shutdown signal received');
    httpServer.close(async () => {
      logger.info('HTTP server closed');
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
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});
