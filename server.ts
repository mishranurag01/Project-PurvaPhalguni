import { productionBrowserHeaders } from './src/server/productionHeaders';
import { developmentAccess } from './scripts/developmentAccess';
/**
 * PurvaPhalguni Full-Stack Server
 *
 * Runs Express backend authorization and API layer with Vite mounted in middleware mode.
 */

import path from 'path';
import express from 'express';
import { createApp } from './src/server/app';
import { createServer as createViteServer } from 'vite';

async function startServer() {
  const access = process.env.NODE_ENV === 'production' ? undefined : developmentAccess();
  const app = express();
  if (access) app.use(access.guard);
  // Liveness only: no Firebase/provider calls and no deployment metadata.
  app.get('/healthz', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).json({ status: 'process-ready' });
  });
  app.use(createApp());
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = access?.host || '0.0.0.0';

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    const headers = productionBrowserHeaders(distPath);
    app.use((req,res,next) => {
      res.set(headers);
      if (!req.path.startsWith('/assets/')) res.setHeader('Cache-Control','no-store');
      next();
    });
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`PurvaPhalguni full-stack server running on http://${HOST}:${PORT}`);
  });
}

// Only start when executed directly (not when imported in tests)
if (process.env.NODE_ENV !== 'test') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
