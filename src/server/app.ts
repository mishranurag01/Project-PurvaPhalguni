import { API_SECURITY_HEADERS } from '../shared/browserSecurity';
import { messagesRouter } from './messages';
import { ApiRequestBudget, DEFAULT_API_LIMITS, apiBudget, type ApiLimits } from './apiRateLimit';
import { adminPublicRouter } from './adminPublic';
import { founderWishlistRouter } from './founderWishlist';
/**
 * Express Application Factory for PurvaPhalguni Backend
 *
 * Configures bounded request parsing, explicit CORS allowlisting, security headers,
 * API routing, and centralized error handling.
 */

import express, { Express, Request, Response, NextFunction } from 'express';
import { apiRouter } from './api';
import { clientProfileRouter } from './clientProfile';
import { feedbackRouter } from './feedback';
import { authEmailActionsRouter } from './authEmailActions';
import { studioRouter } from './studio';
import { bookingRequestsRouter } from './bookingRequests';
import { createReceiptVerificationService } from './receiptServices';
import { affiliatePortalRouter } from './affiliatePortal';

export function createApp(options: { rateLimits?: Partial<ApiLimits> } = {}): Express {
  const app = express();
  app.locals.apiRequestBudget = new ApiRequestBudget({ ...DEFAULT_API_LIMITS, ...options.rateLimits });

  app.locals.apiAuthenticatedBudgets = true;
  app.set('trust proxy', false);

  // Mount exactly as the API router does, including Express's case-insensitive paths.
  app.use('/api', (_req, res, next) => {
    for (const [key,value] of Object.entries(API_SECURITY_HEADERS)) res.setHeader(key,value);
    res.setHeader('Cache-Control','no-store');
    next();
  });

  // Baseline browser security headers. A strict CSP should be added after auditing
  // the app's inline scripts, styles, and external resource requirements.
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', res.getHeader('Referrer-Policy') || 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Never reflect arbitrary origins when credentials are enabled.
  const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const developmentOrigins =
    process.env.NODE_ENV === 'production'
      ? []
      : [
          'http://localhost:3000',
          'http://127.0.0.1:3000',
          'http://localhost:5173',
          'http://127.0.0.1:5173'
        ];
  const allowedOrigins = new Set([...configuredOrigins, ...developmentOrigins]);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');

    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    }

    if (req.method === 'OPTIONS') {
      if (origin && !allowedOrigins.has(origin)) {
        res.status(403).end();
        return;
      }
      res.status(204).end();
      return;
    }
    next();
  });

  // CORS/preflight is cheap; allowed origins must also see budget responses.
  // Budget every API route before parsing, token verification or Firebase reads.
  // Use the socket peer, never caller-supplied forwarding headers.
  app.use('/api', apiBudget('ip', req => req.socket.remoteAddress || 'unknown'));

  // Bound request sizes to reduce accidental or malicious memory exhaustion.
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb', parameterLimit: 100 }));

  // Same-origin process liveness used by the website's non-blocking status control.
  // This is intentionally separate from Firebase, booking and payment readiness.
  app.get('/api/wake', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ status: 'process-ready' });
  });

  // Public feedback, validated and rate-limited server-side.
  app.use('/api/public/founder-wishlist', founderWishlistRouter);
  app.use('/api/feedback', feedbackRouter);
  app.use('/api/auth-actions', authEmailActionsRouter);
  app.use('/api/client-profile', clientProfileRouter);
  app.use('/api/messages', messagesRouter);

  // Mount API Router under /api
  app.use(['/api/administration-public', '/api/settings', '/api/services'], apiBudget('public', req => req.ip || 'unknown'));
  app.use('/api/administration-public', adminPublicRouter);
  app.use('/api/studio', studioRouter);
  // Affiliate-scoped Firestore reads; unmatched paths fall through to the legacy router.
  app.use('/api/affiliate', affiliatePortalRouter);
  app.use('/api/bookings', bookingRequestsRouter);
  app.use('/api/receipt', createReceiptVerificationService());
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
    const message = statusCode >= 500 && process.env.NODE_ENV === 'production'
      ? 'An unexpected server error occurred.'
      : err.message || 'An unexpected server error occurred.';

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
