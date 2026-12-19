import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { loadSession } from './middleware/auth.js';
import { corsHeaders } from './middleware/cors.js';
import { createLimiters, csrfGuard, errorHandler, notFoundApi } from './middleware/security.js';
import { loadContent } from './services/content.js';
import { authRoutes } from './routes/auth.js';
import { mapRoutes } from './routes/map.js';
import { practiceRoutes } from './routes/practice.js';
import { missionRoutes } from './routes/missions.js';
import { classRoutes } from './routes/classes.js';
import { journalRoutes } from './routes/journal.js';
import { leaderboardRoutes } from './routes/leaderboard.js';
import { adminRoutes } from './routes/admin.js';

export function createApp({ db, config, logger = console, limitFactor = 1 }) {
  const content = loadContent();
  const limiters = createLimiters(limitFactor);
  const ctx = { db, config, content, limiters };

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'"],   // React dùng thuộc tính style nội tuyến
        'img-src': ["'self'", 'data:'],
        'font-src': ["'self'"],
        'connect-src': ["'self'"],
        'frame-ancestors': ["'none'"],
        'upgrade-insecure-requests': null,             // để chạy được cả khi chưa có HTTPS (mạng nội bộ)
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // API được gọi từ giao diện ở tên miền khác
    strictTransportSecurity: config.isProd && config.cookieSecure !== 'false',
  }));
  app.use('/api', corsHeaders(config));
  app.use(cookieParser());
  app.use(express.json({ limit: '20kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  const api = express.Router();
  api.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  api.use(limiters.general);
  api.use(csrfGuard);
  api.use(loadSession(db));
  api.use((req, res, next) => (['GET', 'HEAD'].includes(req.method) ? next() : limiters.write(req, res, next)));
  api.use(authRoutes(ctx));
  api.use(mapRoutes(ctx));
  api.use(practiceRoutes(ctx));
  api.use(missionRoutes(ctx));
  api.use(classRoutes(ctx));
  api.use(journalRoutes(ctx));
  api.use(leaderboardRoutes(ctx));
  api.use(adminRoutes(ctx));
  api.use(notFoundApi);
  app.use('/api', api);

  // Phục vụ giao diện đã build (khi chạy production hoặc kiểm tra bản build).
  const dist = config.clientDist;
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use(errorHandler(logger));
  return app;
}
