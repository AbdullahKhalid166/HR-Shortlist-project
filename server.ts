import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import { PORT } from './server/config.ts';
import { getDb } from './server/db.ts';
import { seedDatabase } from './server/seed.ts';
import { apiRouter } from './server/routes.ts';

async function bootstrap() {
  getDb();
  const seedInfo = seedDatabase();
  console.log(`[db] ${seedInfo.summary}`);

  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '4mb' }));
  app.use(cookieParser());

  // Mount API v1
  app.use('/api/v1', apiRouter);

  // Unknown API route returns standard error shape
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API endpoint not found.' } });
  });

  const apiOnly = process.argv.includes('--api-only');
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!apiOnly && process.env.NODE_ENV !== 'production' && !fs.existsSync(distDir)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    // Serve built SPA if present so http://localhost:3000 also works standalone
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else if (apiOnly) {
    app.get('/', (_req, res) => {
      res.json({
        name: 'Shortlist API',
        status: 'ok',
        message: 'API running on port ' + PORT + '. Open the Vite client on http://localhost:5173',
        openapi: '/api/v1/openapi.json',
      });
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      apiOnly
        ? `[shortlist] API running on http://localhost:${PORT} (Vite client proxies /api from http://localhost:5173)`
        : `[shortlist] server running on http://localhost:${PORT}`
    );
  });
}

bootstrap().catch((err) => {
  console.error('[shortlist] fatal boot error:', err);
  process.exit(1);
});
