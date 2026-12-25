import http from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { config, isAiConfigured } from './config/env.js';
import { createApp } from './app.js';
import { initDatabase } from './db/schema.js';
import { closePool } from './db/pool.js';
import { registerSocketHandlers } from './sockets/socketHandler.js';
import { simulatorService } from './services/simulatorService.js';
import { logger } from './utils/logger.js';

let isShuttingDown = false;

async function startServer() {
  if (config.jwtSecretWarning) {
    logger.warn(
      'JWT_SECRET is not set; using an ephemeral random secret for development. Set JWT_SECRET in .env for persistent logins across restarts.'
    );
  }

  logger.info('Starting Krikbuzz Live...', {
    env: config.nodeEnv,
    port: config.port,
    demoMatchId: config.demoMatchId,
    simulatorIntervalMs: config.simulatorIntervalMs,
    geminiConfigured: isAiConfigured(),
    geminiModel: config.geminiModel,
  });

  // 1. Initialize PostgreSQL schema & seed demo match before accepting traffic
  await initDatabase();

  // 2. Create Express app, HTTP server, and Socket.IO server
  const app = createApp();
  const server = http.createServer(app);

  const io = new SocketIOServer(server, {
    cors: {
      origin: config.corsOrigins.length > 0 ? config.corsOrigins : true,
      credentials: true,
    },
    pingInterval: 15_000,
    pingTimeout: 20_000,
  });

  app.set('io', io);
  registerSocketHandlers(io);
  simulatorService.attachIo(io);

  // 3. Start listening
  await new Promise((resolve) => {
    server.listen(config.port, '0.0.0.0', resolve);
  });
  logger.info(`Krikbuzz Live listening on http://localhost:${config.port}`);

  // 4. Auto-start the single-instance demo match simulator (no manual start button required)
  if (config.simulatorEnabled) {
    await simulatorService.start();
  } else {
    logger.warn('SIMULATOR_ENABLED is false — automatic ball simulator is paused.');
  }

  // 5. Graceful shutdown for Render / Ctrl+C
  async function shutdown(signal) {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info(`Received ${signal}. Shutting down gracefully...`);

    simulatorService.stop();

    await new Promise((resolve) => {
      io.close(() => resolve());
    });

    await new Promise((resolve) => {
      server.close(() => resolve());
    });

    await closePool();
    logger.info('Shutdown complete.');
    process.exit(0);
  }

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Promise Rejection', {
      message: reason instanceof Error ? reason.message : String(reason),
    });
  });

  process.on('uncaughtException', (err) => {
    logger.error('Uncaught Exception', { message: err.message });
    void shutdown('uncaughtException');
  });
}

startServer().catch((err) => {
  logger.error('Fatal startup error', { message: err.message });
  process.exit(1);
});
