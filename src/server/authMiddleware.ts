import { authenticatedApiBudget } from './apiRateLimit';
import { isActiveAdminMembership, isActiveStatus } from '../shared/accountStatus';
/**
 * Server Authorization & Authentication Middleware
 *
 * Enforces server-authoritative authentication and role-based access control.
 * CRITICAL SECURITY PRINCIPLES:
 * 1. Derives authenticated identity strictly from validated server session token.
 * 2. Never trusts user ID, role, or permissions supplied by frontend headers or request body.
 * 3. Restricts clients to their own records.
 * 4. Restricts practitioners to assigned clients with valid consent.
 * 5. Restricts admin endpoints exclusively to authorized administrators.
 * 6. Returns standard 401 and 403 responses without exposing private records.
 */

import { Request, Response, NextFunction } from 'express';
import { ServerSession, ServerSessionStore } from './sessionStore';
import { UserRole, UserProfile } from '../types/practice';
import { PracticeStore } from '../services/store';
import { getFirebaseAdminServices } from './firebaseAdmin';

// Extend Express Request interface to include server session
declare global {
  namespace Express {
    interface Request {
      session?: ServerSession;
      authenticatedUser?: UserProfile;
    }
  }
}

/**
 * Parses cookies from Cookie header without requiring external cookie-parser dependency
 */
export function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const [name, ...rest] = pair.trim().split('=');
    if (name && rest.length > 0) {
      try {
        cookies[name.trim()] = decodeURIComponent(rest.join('=').trim());
      } catch {
        if (name.trim() !== 'session_token' && name.trim() !== 'auth_token') continue;
        throw Object.assign(new Error('Malformed cookie encoding.'), {
          status: 400, code: 'INVALID_COOKIE'
        });
      }
    }
  }
  return cookies;
}

/**
 * Extracts session token from Authorization header (Bearer <token>) or session_token cookie.
 */
export function extractToken(req: Request): string | null {
  // 1. Check Authorization Bearer header
  const authHeader = req.headers.authorization;
  if (authHeader && typeof authHeader === 'string') {
    const parts = authHeader.split(' ');
    if (parts.length === 2 && parts[0].toLowerCase() === 'bearer') {
      return parts[1].trim();
    }
  }

  // 2. Check Cookie (HttpOnly cookie: session_token)
  const cookies = parseCookies(req.headers.cookie);
  if (cookies['session_token']) {
    return cookies['session_token'];
  }
  if (cookies['auth_token']) {
    return cookies['auth_token'];
  }

  return null;
}

/**
 * Middleware: Enforces that the request has a valid, active server session.
 * Fails with HTTP 401 if token is missing, expired, or invalid.
 */
export function authenticateToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  return authenticateTokenInternal(req, res, next).catch(next);
}

async function authenticateTokenInternal(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);

  if (!token) {
    res.status(401).json({
      success: false,
      error: {
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Authentication required. Missing Firebase ID token.'
      },
      timestamp: Date.now()
    });
    return;
  }

  // Keep compatibility with server sessions created by the development-only
  // legacy routes, while allowing Firebase ID tokens for the real auth system.
  const legacySession = ServerSessionStore.getSession(token);
  if (legacySession && process.env.NODE_ENV !== 'production' && process.env.STUDIO_BACKEND_ENABLED !== 'true') {
    if (!authenticatedApiBudget(req, res, legacySession.userId)) return;
    const legacyUser = PracticeStore.getUsers().find((u) => u.id === legacySession.userId);
    if (!legacyUser) {
      ServerSessionStore.revokeSession(token);
      res.status(401).json({
        success: false,
        error: { code: 'AUTHENTICATION_REQUIRED', message: 'User account not found or was removed.' },
        timestamp: Date.now()
      });
      return;
    }
    if (legacyUser.activeStatus === 'deactivated' || legacyUser.activeStatus === 'suspended' || legacyUser.activeStatus === 'pending') {
      ServerSessionStore.revokeSession(token);
      res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_RESTRICTED', message: `Account is currently ${legacyUser.activeStatus}. Access denied.` },
        timestamp: Date.now()
      });
      return;
    }
    req.session = legacySession;
    req.authenticatedUser = legacyUser;
    next();
    return;
  }

  try {
    const { auth, db } = getFirebaseAdminServices();
    const decoded = await auth.verifyIdToken(token, true);
    if (!authenticatedApiBudget(req, res, decoded.uid)) return;
    const userSnapshot = await db.collection('users').doc(decoded.uid).get();
    const adminSnapshot = await db.collection('admins').doc(decoded.uid).get();

    let rawProfile: Record<string, unknown>;
    let role: UserRole;
    if (userSnapshot.exists) {
      rawProfile = (userSnapshot.data() || {}) as Record<string, unknown>;
      if (rawProfile.id !== decoded.uid) {
        res.status(403).json({
          success: false,
          error: { code: 'PROFILE_ID_MISMATCH', message: 'The account profile is not valid for this identity.' },
          timestamp: Date.now()
        });
        return;
      }
      if (rawProfile.role !== 'client' && rawProfile.role !== 'affiliate' && rawProfile.role !== 'admin') {
        res.status(403).json({
          success: false,
          error: { code: 'ROLE_NOT_AUTHORIZED', message: 'This account has no authorized portal role.' },
          timestamp: Date.now()
        });
        return;
      }
      role = rawProfile.role;
      if (role === 'admin' && !adminSnapshot.exists) {
        res.status(403).json({
          success: false,
          error: { code: 'ADMIN_NOT_AUTHORIZED', message: 'Administrator access has not been authorized.' },
          timestamp: Date.now()
        });
        return;
      }
    } else if (adminSnapshot.exists) {
      rawProfile = (adminSnapshot.data() || {}) as Record<string, unknown>;
      role = 'admin';
    } else {
      res.status(403).json({
        success: false,
        error: { code: 'PROFILE_NOT_FOUND', message: 'No authorized PurvaPhalguni profile was found for this account.' },
        timestamp: Date.now()
      });
      return;
    }

    const activeStatus = rawProfile.activeStatus === undefined ? 'active' : rawProfile.activeStatus;
    if (!isActiveStatus(rawProfile.activeStatus) || (role === 'admin' && !isActiveAdminMembership(adminSnapshot.data()))) {
      res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_RESTRICTED', message: `Account is currently ${activeStatus}. Access denied.` },
        timestamp: Date.now()
      });
      return;
    }

    const email = typeof rawProfile.email === 'string' ? rawProfile.email : (decoded.email || '');
    const name = typeof rawProfile.name === 'string' ? rawProfile.name : (email.split('@')[0] || 'User');
    const user: UserProfile = {
      id: decoded.uid,
      email,
      name,
      role,
      consentGiven: rawProfile.consentGiven === true,
      consentWithdrawn: rawProfile.consentWithdrawn === true,
      activeStatus: 'active',
      ...(typeof rawProfile.phone === 'string' ? { phone: rawProfile.phone } : {}),
      ...(typeof rawProfile.assignedAffiliateId === 'string' ? { assignedAffiliateId: rawProfile.assignedAffiliateId } : {}),
    };
    const now = Date.now();
    const session: ServerSession = {
      token,
      userId: decoded.uid,
      role,
      email: email.toLowerCase().trim(),
      name,
      createdAt: typeof decoded.iat === 'number' ? decoded.iat * 1000 : now,
      expiresAt: typeof decoded.exp === 'number' ? decoded.exp * 1000 : now,
      lastAccessedAt: now
    };

    req.session = session;
    req.authenticatedUser = user;
    next();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const credentialConfigurationError =
      message.toLowerCase().includes('default credentials') ||
      message.toLowerCase().includes('service account') ||
      message.toLowerCase().includes('private key') ||
      message.toLowerCase().includes('credential');

    res.status(credentialConfigurationError ? 503 : 401).json({
      success: false,
      error: {
        code: credentialConfigurationError ? 'AUTH_PROVIDER_NOT_CONFIGURED' : 'AUTHENTICATION_REQUIRED',
        message: credentialConfigurationError
          ? 'Server-side Firebase Authentication is not configured. Set trusted hosting credentials.'
          : 'Invalid, expired, or revoked Firebase ID token. Please sign in again.'
      },
      timestamp: Date.now()
    });
  }
}

/**
 * Middleware: Enforces that the authenticated user possesses one of the allowed roles.
 * Must be preceded by authenticateToken, or runs authenticateToken automatically if not present.
 * Returns HTTP 401 if unauthenticated, and HTTP 403 on role mismatch.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    // If authenticateToken has not run yet, run it first
    if (!req.session) {
      authenticateToken(req, res, (error?: unknown) => {
        if (error) { next(error); return; }
        if (!req.session) return;
        if (!allowedRoles.includes(req.session.role)) {
          res.status(403).json({
            success: false,
            error: {
              code: 'PERMISSION_DENIED',
              message: `Access denied: Role "${req.session.role}" lacks the required authorization tier.`
            },
            timestamp: Date.now()
          });
          return;
        }
        next();
      });
      return;
    }

    // Role is derived STRICTLY from req.session.role (validated by server)
    if (!allowedRoles.includes(req.session.role)) {
      res.status(403).json({
        success: false,
        error: {
          code: 'PERMISSION_DENIED',
          message: `Access denied: Role "${req.session.role}" lacks the required authorization tier.`
        },
        timestamp: Date.now()
      });
      return;
    }

    next();
  };
}

/**
 * Reusable Express Middleware: Strictly enforces Administrator role for /api/admin/* endpoints.
 */
export const requireAdmin = requireRole('admin');

/**
 * Reusable Express Middleware: Strictly enforces Affiliate practitioner (or Administrator) role for /api/affiliate/* endpoints.
 */
export const requireAffiliate = requireRole('affiliate', 'admin');

/**
 * Reusable Express Middleware: Strictly enforces Client (or Administrator) role for /api/client/* endpoints.
 */
export const requireClient = requireRole('client', 'admin');

/**
 * Reusable Express Router Middleware:
 * Inspects request URL path and automatically enforces strict role-based access for:
 * - /api/admin/* (admin only)
 * - /api/affiliate/* (affiliate & admin)
 * - /api/client/* and /api/clients/* (client, affiliate, admin subject to boundary checks)
 */
export function roleBasedPathAccessControl(req: Request, res: Response, next: NextFunction): void {
  const urlPath = (req.baseUrl + req.path).toLowerCase();

  // 1. /api/admin/*: Exclusively administrators
  if (urlPath.includes('/api/admin') || urlPath.startsWith('/admin')) {
    requireAdmin(req, res, next);
    return;
  }

  // 2. /api/affiliate/*: Strictly affiliates and administrators
  if (urlPath.includes('/api/affiliate') || urlPath.startsWith('/affiliate')) {
    requireAffiliate(req, res, next);
    return;
  }

  // 3. /api/client/*: Strictly authenticated client/admin/affiliate
  if (urlPath.includes('/api/client') || urlPath.startsWith('/client')) {
    authenticateToken(req, res, next);
    return;
  }

  next();
}


/**
 * Authorization Rule: Evaluates whether the authenticated session is permitted to access a client's records.
 *
 * Rules:
 * - Admin: Full practice access.
 * - Client: Can ONLY access their own records (session.userId === clientId).
 * - Affiliate: Can ONLY access clients assigned to them (client.assignedAffiliateId === session.userId).
 *   If requireConsent is true, client must have given consent and not withdrawn it.
 */
export type ClientAccessDenial = {
  authorized: false;
  statusCode: 403 | 404;
  code: 'PERMISSION_DENIED' | 'RESOURCE_NOT_FOUND';
  error: string;
};

export type ClientAccessDecision =
  | { authorized: true; statusCode: 200 }
  | ClientAccessDenial;

export function evaluateClientAccess(
  session: ServerSession,
  targetClientId: string,
  options: { requireConsent?: boolean } = {}
): ClientAccessDecision {
  const users = PracticeStore.getUsers();
  const targetClient = users.find((u) => u.id === targetClientId && u.role === 'client');

  if (!targetClient) {
    return {
      authorized: false,
      statusCode: 404,
      code: 'RESOURCE_NOT_FOUND',
      error: 'Client record not found.'
    };
  }

  // 1. Admin access
  if (session.role === 'admin') {
    return { authorized: true, statusCode: 200 };
  }

  // 2. Client access: strictly own records
  if (session.role === 'client') {
    if (session.userId !== targetClientId) {
      return {
        authorized: false,
        statusCode: 403,
        code: 'PERMISSION_DENIED',
        error: 'Access denied: You are not authorized to view records belonging to another client.'
      };
    }
    return { authorized: true, statusCode: 200 };
  }

  // 3. Affiliate access: strictly assigned clients
  if (session.role === 'affiliate') {
    if (targetClient.assignedAffiliateId !== session.userId) {
      return {
        authorized: false,
        statusCode: 403,
        code: 'PERMISSION_DENIED',
        error: 'Access denied: You are not the assigned practitioner for this client.'
      };
    }

    if (options.requireConsent) {
      if (!targetClient.consentGiven || targetClient.consentWithdrawn) {
        return {
          authorized: false,
          statusCode: 403,
          code: 'PERMISSION_DENIED',
          error: 'Access denied: Informed consent has not been provided or was withdrawn by the client.'
        };
      }
    }

    return { authorized: true, statusCode: 200 };
  }

  return {
    authorized: false,
    statusCode: 403,
    code: 'PERMISSION_DENIED',
    error: 'Access denied: Insufficient permission tier.'
  };
}

/**
 * Sanitizes user profile to ensure private secrets (passwords, salts, hashes) are NEVER leaked.
 */
export function sanitizeUserProfile(user: UserProfile): Omit<UserProfile, 'passwordHash' | 'passwordSalt'> {
  const { passwordHash, passwordSalt, ...safeUser } = user;
  return safeUser;
}
