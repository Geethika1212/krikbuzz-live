import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { config } from './config/env.js';
import { generalApiLimiter } from './middleware/rateLimit.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import healthRoutes from './routes/healthRoutes.js';
import authRoutes from './routes/authRoutes.js';
import matchRoutes from './routes/matchRoutes.js';
import predictionRoutes from './routes/predictionRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import aiRoutes from './routes/aiRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '..', 'public');

export function createApp() {
  const app = express();

  // Required on Render/reverse proxies so rate-limiting uses real client IP
  app.set('trust proxy', 1);

  // Security headers with CSP compatible with Socket.IO + Google Fonts
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  // CORS configuration
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (config.corsOrigins.length === 0) {
          // Allow same-origin and localhost dev origins when CORS_ORIGIN is not restricted
          return callback(null, true);
        }
        if (config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS policy'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));

  // Lightweight health check aliases for Render
  app.use('/api/health', healthRoutes);
  app.use('/healthz', healthRoutes);

  // REST API routes
  app.use('/api', generalApiLimiter);
  app.use('/api', authRoutes);
  app.use('/api', matchRoutes);
  app.use('/api', predictionRoutes);
  app.use('/api', chatRoutes);
  app.use('/api', aiRoutes);

  // 404 for unknown API paths
  app.use('/api', notFoundHandler);

  // Serve frontend static files
  app.use(express.static(publicDir, { maxAge: config.isProduction ? '1h' : 0 }));

  // SPA fallback to index.html for non-API routes
  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.use(errorHandler);

  return app;
}
