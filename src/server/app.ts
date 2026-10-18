/**
 * Express Application Factory for PurvaPhalguni Backend
 *
 * Configures middleware, security headers, JSON parsing, API routing, and centralized error handling.
 */

import express, { Express, Request, Response, NextFunction } from 'express';
import { apiRouter } from './api';

export function createApp(): Express {
  const app = express();

  // Basic security and parsing middleware
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // CORS configuration
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    res.setHeader('Access-Control-Allow-Credentials', 'true');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Mount API Router under /api
  app.use('/api', apiRouter);

  // Fallback for unmatched /api routes
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'ENDPOINT_NOT_FOUND',
        message: 'The requested API endpoint does not exist.'
      },
      timestamp: Date.now()
    });
  });

  // Centralized Error Handling Middleware
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const statusCode = err.statusCode || err.status || 500;
    const code = err.code || 'INTERNAL_SERVER_ERROR';
    const message = err.message || 'An unexpected server error occurred.';

    res.status(statusCode).json({
      success: false,
      error: {
        code,
        message,
        details: process.env.NODE_ENV !== 'production' ? err.details : undefined
      },
      timestamp: Date.now()
    });
  });

  return app;
}
