import { denyLegacyAuthorityFallback } from './legacyRoutePolicy';
import { authoritativeLegacy } from './authoritativeLegacy';
import { assertTransactionAdmin } from './adminAuthorization';
import { isActiveStatus } from '../shared/accountStatus';
import { effectivePractitionerPermissions } from '../shared/practitionerPermissions';
import { publicAdminProjection } from './adminPublicProjection';
import { readAdminResource } from './adminResources';
import { getFirebaseAdminServices } from './firebaseAdmin';
/**
 * Backend API Routes for PurvaPhalguni
 *
 * Implements server-side authentication and authorization across all endpoints.
 * Enforces fail-closed security, RBAC, ABAC (assignment & consent), and sanitized responses.
 */

import { Router, Request, Response } from 'express';
import {
  authenticateToken,
  requireRole,
  requireAdmin,
  requireAffiliate,
  requireClient,
  roleBasedPathAccessControl,
  evaluateClientAccess,
  sanitizeUserProfile,
  extractToken
} from './authMiddleware';
import { ServerSessionStore } from './sessionStore';
import { PracticeStore } from '../services/store';
import { AstrologyCalculationProvider } from '../services/astrologyCalculationProvider';
import { BookingSession, PractitionerNote, ReadingSummary, ServicePlan, WebsiteSettings } from '../types/practice';

export const apiRouter = Router();

// Frozen prototype administration must never become a second production authority.
apiRouter.use('/admin', (_req, res, next) => {
  if (process.env.NODE_ENV === 'production' || process.env.STUDIO_BACKEND_ENABLED === 'true') {
    res.status(410).json({ success: false, error: { code: 'LEGACY_ADMIN_DISABLED', message: 'Use the Firebase-authorized /api/studio/administration API.' }, timestamp: Date.now() });
    return;
  }
  next();
});

// Reusable Role-Based Path Access Control Middleware:
// Strictly enforces role authorization on /admin/* (admin only), /affiliate/* (affiliate/admin), and /client/* endpoints
apiRouter.use(roleBasedPathAccessControl);
apiRouter.use(authoritativeLegacy);
apiRouter.use(denyLegacyAuthorityFallback);

// ============================================================================
// 1. AUTHENTICATION & SESSION ENDPOINTS
// ============================================================================

/**
 * POST /api/auth/login
 * Unified sign-in for all user roles.
 * Validates credentials via scrypt, creates a server session token, and sets HttpOnly cookie.
 */
apiRouter.post('/auth/login', async (req: Request, res: Response) => {
  // Production authentication is Firebase-only. Never issue legacy in-memory
  // sessions from the old PracticeStore credential database.
  if (process.env.NODE_ENV === 'production' || process.env.STUDIO_BACKEND_ENABLED === 'true') {
    res.status(410).json({
      success: false,
      error: { code: 'LEGACY_AUTH_DISABLED', message: 'Use Firebase Authentication to sign in.' },
      timestamp: Date.now()
    });
    return;
  }
  try {
    const { email, password } = req.body || {};
    const cleanEmail = (email || '').toLowerCase().trim();
    const cleanPassword = typeof password === 'string' ? password : '';

    if (!cleanEmail || !cleanPassword.trim()) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Email and password are required.' },
        timestamp: Date.now()
      });
      return;
    }

    const authResult = await PracticeStore.authenticateUser(cleanEmail, cleanPassword);
    if (!authResult.success || !authResult.user) {
      // Safe generic failure response to prevent account enumeration
      res.status(401).json({
        success: false,
        error: {
          code: 'AUTHENTICATION_REQUIRED',
          message: 'Invalid email or password.'
        },
        timestamp: Date.now()
      });
      return;
    }

    const user = authResult.user;

    // Issue cryptographically secure server session token
    const session = ServerSessionStore.createSession(user);

    // Set secure HttpOnly cookie
    res.cookie('session_token', session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: ServerSessionStore.DEFAULT_TTL_MS,
      path: '/'
    });

    PracticeStore.logAction(
      user.id,
      user.name,
      user.role,
      'LOGIN',
      `Server session established for ${user.email} (${user.role}).`
    );

    res.status(200).json({
      success: true,
      data: {
        token: session.token,
        role: user.role,
        user: sanitizeUserProfile(user),
        expiresAt: session.expiresAt
      },
      message: 'Authentication successful.',
      timestamp: Date.now()
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Authentication could not be completed. Please try again.' },
      timestamp: Date.now()
    });
  }
});

/**
 * POST /api/auth/register-client
 * Self-registration for clients with scrypt hashing and immediate session establishment.
 */
apiRouter.post('/auth/register-client', async (req: Request, res: Response) => {
  // Client registration is handled by Firebase Authentication in the browser.
  // The legacy server-side password-hash flow is not available in production.
  if (process.env.NODE_ENV === 'production' || process.env.STUDIO_BACKEND_ENABLED === 'true') {
    res.status(410).json({
      success: false,
      error: { code: 'LEGACY_AUTH_DISABLED', message: 'Use the client registration form backed by Firebase Authentication.' },
      timestamp: Date.now()
    });
    return;
  }
  try {
    const { name, email, password, phone, birthDate, birthTime, birthCity, primaryIntention, consentAccepted } =
      req.body || {};

    const regResult = await PracticeStore.registerClient({
      name,
      email,
      password,
      phone,
      birthDate,
      birthTime,
      birthCity,
      primaryIntention,
      consentAccepted
    });

    if (!regResult.success || !regResult.user) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: regResult.error || 'Registration failed.' },
        timestamp: Date.now()
      });
      return;
    }

    const newClient = regResult.user;
    const session = ServerSessionStore.createSession(newClient);

    res.cookie('session_token', session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: ServerSessionStore.DEFAULT_TTL_MS,
      path: '/'
    });

    res.status(201).json({
      success: true,
      data: {
        token: session.token,
        role: 'client',
        user: sanitizeUserProfile(newClient),
        expiresAt: session.expiresAt
      },
      message: 'Client account registered successfully.',
      timestamp: Date.now()
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: error?.message || 'Registration failed.' },
      timestamp: Date.now()
    });
  }
});

/**
 * GET /api/auth/me
 * Derives current identity from validated server session token.
 */
apiRouter.get('/auth/me', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const user = req.authenticatedUser!;

  res.status(200).json({
    success: true,
    data: {
      userId: session.userId,
      role: session.role,
      user: sanitizeUserProfile(user),
      expiresAt: session.expiresAt
    },
    timestamp: Date.now()
  });
});

/**
 * POST /api/auth/logout
 * Invalidates the server session token and clears the authentication cookie.
 */
apiRouter.post('/auth/logout', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  ServerSessionStore.revokeSession(session.token);

  res.clearCookie('session_token', { path: '/' });

  PracticeStore.logAction(
    session.userId,
    session.name,
    session.role,
    'LOGOUT',
    `Server session invalidated for ${session.email}.`
  );

  res.status(200).json({
    success: true,
    data: null,
    message: 'Session invalidated and logged out successfully.',
    timestamp: Date.now()
  });
});

// ============================================================================
// 2. BOOKINGS ENDPOINTS (ROLE-SCOPED)
// ============================================================================

/**
 * GET /api/bookings
 * Scoped by server session:
 * - Client: only bookings where clientId === session.userId
 * - Affiliate: only bookings where affiliateId === session.userId
 * - Admin: all platform bookings
 */
apiRouter.get('/bookings', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const allBookings = PracticeStore.getBookings();

  let scopedBookings: BookingSession[] = [];
  if (session.role === 'admin') {
    scopedBookings = allBookings;
  } else if (session.role === 'affiliate') {
    scopedBookings = allBookings.filter((b) => b.affiliateId === session.userId);
  } else if (session.role === 'client') {
    scopedBookings = allBookings.filter((b) => b.clientId === session.userId);
  }

  res.status(200).json({
    success: true,
    data: scopedBookings,
    timestamp: Date.now()
  });
});

/**
 * GET /api/bookings/:id
 * Retrieves a single booking with strict ownership check.
 */
apiRouter.get('/bookings/:id', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const bookingId = req.params.id;
  const booking = PracticeStore.getBookings().find((b) => b.id === bookingId);

  if (!booking) {
    res.status(404).json({
      success: false,
      error: { code: 'RESOURCE_NOT_FOUND', message: 'Booking session not found.' },
      timestamp: Date.now()
    });
    return;
  }

  // Ownership check
  if (session.role === 'admin') {
    // Admin allowed
  } else if (session.role === 'client') {
    if (booking.clientId !== session.userId) {
      res.status(403).json({
        success: false,
        error: { code: 'PERMISSION_DENIED', message: 'Access denied: You can only view your own bookings.' },
        timestamp: Date.now()
      });
      return;
    }
  } else if (session.role === 'affiliate') {
    if (booking.affiliateId !== session.userId) {
      res.status(403).json({
        success: false,
        error: { code: 'PERMISSION_DENIED', message: 'Access denied: You can only view bookings assigned to you.' },
        timestamp: Date.now()
      });
      return;
    }
  } else {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'Access denied.' },
      timestamp: Date.now()
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: booking,
    timestamp: Date.now()
  });
});

/**
 * POST /api/bookings
 * Creates a new booking.
 * SECURITY: If created by an authenticated client, server derives clientId from session.userId,
 * completely ignoring any forged clientId in req.body.
 */
apiRouter.post('/bookings', authenticateToken, (req: Request, res: Response) => {
  // A booking must never be confirmed before trusted payment and per-session
  // consent verification. The legacy endpoint cannot perform those checks.
  // Keep production fail-closed until the Razorpay checkout flow is wired.
  if (process.env.NODE_ENV === 'production' || process.env.STUDIO_BACKEND_ENABLED === 'true') {
    res.status(503).json({
      success: false,
      error: { code: 'SECURE_CHECKOUT_NOT_CONFIGURED', message: 'Online booking is temporarily unavailable until secure payment and consent verification are configured.' },
      timestamp: Date.now()
    });
    return;
  }
  const session = req.session!;
  const body = req.body || {};

  // Only a client may book for themselves; admins may create a booking for an existing client.
  if (session.role !== 'client' && session.role !== 'admin') {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'Only clients or administrators can create bookings.' },
      timestamp: Date.now()
    });
    return;
  }

  const requestedClientId = session.role === 'client' ? session.userId : body.clientId;
  if (!requestedClientId || typeof requestedClientId !== 'string') {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'A valid client account is required.' },
      timestamp: Date.now()
    });
    return;
  }

  const client = PracticeStore.getUsers().find(
    (user) => user.id === requestedClientId && user.role === 'client'
  );
  if (!client) {
    res.status(404).json({
      success: false,
      error: { code: 'RESOURCE_NOT_FOUND', message: 'Client account not found.' },
      timestamp: Date.now()
    });
    return;
  }

  if (session.role === 'client' && (!client.consentGiven || client.consentWithdrawn)) {
    res.status(403).json({
      success: false,
      error: { code: 'CONSENT_REQUIRED', message: 'Please provide valid informed consent before booking.' },
      timestamp: Date.now()
    });
    return;
  }

  const serviceId = typeof body.serviceId === 'string' ? body.serviceId : '';
  const service = PracticeStore.getServices().find(
    (item) => item.id === serviceId && item.isActive
  );
  if (!service) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_SERVICE', message: 'Choose an available service.' },
      timestamp: Date.now()
    });
    return;
  }

  const date = typeof body.date === 'string' ? body.date : '';
  const timeSlot = typeof (body.timeSlot || body.time) === 'string' ? (body.timeSlot || body.time).trim() : '';
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00.000Z') : null;
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date ||
      date < new Date().toISOString().slice(0, 10) || !timeSlot || timeSlot.length > 80) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Provide a valid current/future date and a valid time slot.' },
      timestamp: Date.now()
    });
    return;
  }

  const birthDate = client.birthDate || '';
  const birthTime = client.birthTime || '';
  const birthCity = client.birthCity || '';
  const latitude = Number(client.latitude);
  const longitude = Number(client.longitude);
  if (!birthDate || !birthTime || !birthCity || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    res.status(400).json({
      success: false,
      error: { code: 'CLIENT_DETAILS_REQUIRED', message: 'Complete your birth details in your profile before booking.' },
      timestamp: Date.now()
    });
    return;
  }

  const affiliate = client.assignedAffiliateId
    ? PracticeStore.getUsers().find((user) => user.id === client.assignedAffiliateId && user.role === 'affiliate')
    : undefined;
  const now = new Date().toISOString();
  const newBooking: BookingSession = {
    id: `booking-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    clientId: client.id,
    clientName: client.name,
    clientEmail: client.email,
    affiliateId: affiliate?.id || 'unassigned',
    affiliateName: affiliate?.name || 'Pending assignment',
    serviceId: service.id,
    serviceCode: service.code,
    serviceName: service.name,
    date,
    timeSlot,
    status: 'pending_verification',
    manualPayment: { decision: 'pending' },
    // Payment must be verified by a trusted payment provider; never trust the browser.
    paymentStatus: 'pending',
    amount: service.price,
    clientIntention: typeof body.clientIntention === 'string'
      ? body.clientIntention.trim().slice(0, 2000)
      : client.primaryIntention || '',
    birthDetailsSnapshot: {
      date: birthDate,
      time: birthTime,
      city: birthCity,
      latitude,
      longitude
    },
    consentSnapshot: {
      agreedAt: client.consentDate ? new Date(client.consentDate).toISOString() : now,
      version: client.consentVersion || 'v2.4',
      disclaimerAcknowledged: !!client.consentGiven && !client.consentWithdrawn
    },
    createdAt: now
  };

  PracticeStore.saveBookings([newBooking, ...PracticeStore.getBookings()]);
  PracticeStore.logAction(
    session.userId,
    session.name,
    session.role,
    'CREATE_BOOKING',
    `Created booking ${newBooking.id} for client ${client.id} and service ${service.id}; payment remains pending verification.`
  );

  res.status(201).json({
    success: true,
    data: newBooking,
    timestamp: Date.now()
  });
});
/**
 * PATCH /api/bookings/:id/status
 * Updates status of a booking.
 * - Client: Can ONLY transition their own booking to 'cancelled'.
 * - Affiliate: Can update status for assigned bookings.
 * - Admin: Can update status for any booking.
 */
apiRouter.patch('/bookings/:id/status', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const bookingId = req.params.id;
  const { status } = req.body || {};

  const allowedStatuses = ['confirmed', 'rescheduled', 'completed', 'cancelled'];
  if (typeof status !== 'string' || !allowedStatuses.includes(status)) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid booking status.' },
      timestamp: Date.now()
    });
    return;
  }

  const allBookings = PracticeStore.getBookings();
  const booking = allBookings.find((b) => b.id === bookingId);

  if (!booking) {
    res.status(404).json({
      success: false,
      error: { code: 'RESOURCE_NOT_FOUND', message: 'Booking not found.' },
      timestamp: Date.now()
    });
    return;
  }

  if (session.role === 'client') {
    if (booking.clientId !== session.userId) {
      res.status(403).json({
        success: false,
        error: { code: 'PERMISSION_DENIED', message: 'Access denied: You can only modify your own bookings.' },
        timestamp: Date.now()
      });
      return;
    }
    if (status !== 'cancelled') {
      res.status(403).json({
        success: false,
        error: { code: 'PERMISSION_DENIED', message: 'Clients are only permitted to cancel bookings.' },
        timestamp: Date.now()
      });
      return;
    }
  } else if (session.role === 'affiliate') {
    if (booking.affiliateId !== session.userId) {
      res.status(403).json({
        success: false,
        error: { code: 'PERMISSION_DENIED', message: 'Access denied: You can only update bookings assigned to you.' },
        timestamp: Date.now()
      });
      return;
    }
  } else if (session.role !== 'admin') {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'Access denied.' },
      timestamp: Date.now()
    });
    return;
  }

  // Prevent legacy status changes from bypassing prepaid and consent policy.
  if (status === 'confirmed' || status === 'completed' || status === 'rescheduled') {
    if (booking.paymentStatus !== 'paid' || !booking.consentSnapshot?.disclaimerAcknowledged || !booking.consentSnapshot?.agreedAt) {
      res.status(409).json({ success: false, error: { code: 'BOOKING_REQUIREMENTS_NOT_MET', message: 'Verified payment and recorded consent are required before progressing this booking.' }, timestamp: Date.now() });
      return;
    }
  }
  if (session.role === 'client' && status === 'cancelled' && booking.paymentStatus === 'paid' && process.env.NODE_ENV === 'production') {
    res.status(409).json({ success: false, error: { code: 'CANCELLATION_REVIEW_REQUIRED', message: 'Paid cancellations require policy evaluation and refund processing.' }, timestamp: Date.now() });
    return;
  }

  const validatedStatus = status as BookingSession['status'];
  const updatedBooking: BookingSession = { ...booking, status: validatedStatus };
  const updatedList = allBookings.map((b) => (b.id === bookingId ? updatedBooking : b));
  PracticeStore.saveBookings(updatedList);

  PracticeStore.logAction(
    session.userId,
    session.name,
    session.role,
    'UPDATE_BOOKING_STATUS',
    `Updated booking ${bookingId} status to "${status}".`
  );

  res.status(200).json({
    success: true,
    data: updatedBooking,
    timestamp: Date.now()
  });
});

/**
 * Temporary manual UPI reconciliation (development server only).
 * Production stays fail-closed until Firebase Admin persistence and identity
 * verification are deployed on a trusted backend.
 */
apiRouter.post('/admin/bookings/:id/manual-payment', authenticateToken, requireAdmin, (req: Request, res: Response) => {
  if (process.env.NODE_ENV === 'production' || process.env.STUDIO_BACKEND_ENABLED === 'true') {
    res.status(503).json({ success: false, error: { code: 'PAYMENT_BACKEND_NOT_CONFIGURED', message: 'Trusted payment verification backend is not deployed.' } });
    return;
  }
  const { decision, reference, reason, slotConfirmed } = req.body || {};
  if (decision !== 'approve' && decision !== 'reject') {
    res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Decision must be approve or reject.' } });
    return;
  }
  const all = PracticeStore.getBookings();
  const booking = all.find(b => b.id === req.params.id);
  if (!booking) {
    res.status(404).json({ success: false, error: { code: 'RESOURCE_NOT_FOUND', message: 'Booking not found.' } });
    return;
  }
  if (booking.paymentStatus !== 'pending' || booking.manualPayment?.decision === 'approved' || booking.status === 'cancelled') {
    res.status(409).json({ success: false, error: { code: 'INVALID_PAYMENT_STATE', message: 'This booking cannot be reviewed again.' } });
    return;
  }
  const cleanReference = typeof reference === 'string' ? reference.trim().toUpperCase() : '';
  const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 500) : '';
  if (decision === 'approve') {
    if (!/^[A-Z0-9-]{6,40}$/.test(cleanReference) || slotConfirmed !== true ||
        !booking.consentSnapshot?.disclaimerAcknowledged || !booking.consentSnapshot?.agreedAt ||
        !Number.isFinite(booking.amount) || booking.amount <= 0) {
      res.status(400).json({ success: false, error: { code: 'VERIFICATION_REQUIRED', message: 'Provide a valid bank reference, independently confirm receipt and appointment slot, and ensure consent is recorded.' } });
      return;
    }
    if (all.some(b => b.id !== booking.id && b.manualPayment?.decision === 'approved' && b.manualPayment.reference === cleanReference)) {
      res.status(409).json({ success: false, error: { code: 'DUPLICATE_TRANSACTION', message: 'This transaction reference is already used.' } });
      return;
    }
  } else if (!cleanReason) {
    res.status(400).json({ success: false, error: { code: 'REASON_REQUIRED', message: 'A rejection reason is required.' } });
    return;
  }
  const approved = decision === 'approve';
  const updated: BookingSession = {
    ...booking,
    status: approved ? 'confirmed' : 'pending_verification',
    paymentStatus: approved ? 'paid' : 'pending',
    manualPayment: { decision: approved ? 'approved' : 'rejected', reference: approved ? cleanReference : undefined,
      reason: approved ? undefined : cleanReason, reviewedBy: req.session!.userId, reviewedAt: new Date().toISOString() }
  };
  PracticeStore.saveBookings(all.map(b => b.id === booking.id ? updated : b));
  PracticeStore.logAction(req.session!.userId, req.session!.name, req.session!.role,
    'MANUAL_UPI_REVIEW', `Booking ${booking.id}: ${decision}; reference ${approved ? cleanReference : 'not accepted'}`);
  res.status(200).json({ success: true, data: updated });
});

// ============================================================================
// 3. CLIENT PROFILE & PRIVATE RECORD ACCESS
// ============================================================================

/**
 * GET /api/clients/:id
 * Retrieves client profile.
 * - Client: only if session.userId === id.
 * - Affiliate: only if assigned to this client.
 * - Admin: allowed.
 * Sanitizes credentials before response.
 */
apiRouter.get('/clients/:id', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const clientId = req.params.id;

  const auth = evaluateClientAccess(session, clientId);
  if (!auth.authorized) {
    res.status(auth.statusCode).json({
      success: false,
      error: { code: auth.statusCode === 404 ? 'RESOURCE_NOT_FOUND' : 'PERMISSION_DENIED', message: auth.error! },
      timestamp: Date.now()
    });
    return;
  }

  const client = PracticeStore.getUsers().find((u) => u.id === clientId && u.role === 'client')!;
  res.status(200).json({
    success: true,
    data: sanitizeUserProfile(client),
    timestamp: Date.now()
  });
});

/**
 * PATCH /api/clients/:id
 * Updates client profile.
 * - Client: can update their own profile (cannot alter role, activeStatus, or assignedAffiliateId).
 * - Admin: can update any client profile.
 * - Affiliate: forbidden (403).
 */
apiRouter.patch('/clients/:id', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const clientId = req.params.id;

  if (session.role === 'client' && session.userId !== clientId) {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'Clients can only modify their own profile.' },
      timestamp: Date.now()
    });
    return;
  }

  if (session.role !== 'client' && session.role !== 'admin') {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'Practitioners cannot directly modify client profile accounts.' },
      timestamp: Date.now()
    });
    return;
  }

  const users = PracticeStore.getUsers();
  const existingClient = users.find((u) => u.id === clientId && u.role === 'client');
  if (!existingClient) {
    res.status(404).json({
      success: false,
      error: { code: 'RESOURCE_NOT_FOUND', message: 'Client profile not found.' },
      timestamp: Date.now()
    });
    return;
  }

  // Explicit allowlists prevent mass-assignment of roles, consent, passwords, and account controls.
  const clientEditableFields = [
    'name', 'phone', 'birthDate', 'birthTime', 'birthCity',
    'latitude', 'longitude', 'timezone', 'primaryIntention'
  ];
  const adminEditableFields = [
    ...clientEditableFields, 'email', 'activeStatus', 'assignedAffiliateId'
  ];
  const allowedFields = session.role === 'admin' ? adminEditableFields : clientEditableFields;
  const rawUpdates = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const updates: Record<string, unknown> = {};

  for (const key of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(rawUpdates, key)) {
      updates[key] = rawUpdates[key];
    }
  }

  if (typeof updates.name === 'string') updates.name = updates.name.trim().slice(0, 120);
  if (typeof updates.phone === 'string') updates.phone = updates.phone.trim().slice(0, 40);
  if (typeof updates.primaryIntention === 'string') updates.primaryIntention = updates.primaryIntention.trim().slice(0, 2000);
  if (typeof updates.email === 'string') updates.email = updates.email.trim().toLowerCase();
  if (typeof updates.birthCity === 'string') updates.birthCity = updates.birthCity.trim().slice(0, 200);
  if (updates.latitude !== undefined && (typeof updates.latitude !== 'number' || !Number.isFinite(updates.latitude) || updates.latitude < -90 || updates.latitude > 90)) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Latitude must be between -90 and 90.' },
      timestamp: Date.now()
    });
    return;
  }
  if (updates.longitude !== undefined && (typeof updates.longitude !== 'number' || !Number.isFinite(updates.longitude) || updates.longitude < -180 || updates.longitude > 180)) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Longitude must be between -180 and 180.' },
      timestamp: Date.now()
    });
    return;
  }
  if (updates.email !== undefined && (typeof updates.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email))) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Provide a valid email address.' },
      timestamp: Date.now()
    });
    return;
  }
  if (updates.activeStatus !== undefined && !['active', 'pending', 'suspended', 'deactivated'].includes(String(updates.activeStatus))) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid account status.' },
      timestamp: Date.now()
    });
    return;
  }
  if (updates.assignedAffiliateId !== undefined &&
      !users.some((u) => u.id === updates.assignedAffiliateId && u.role === 'affiliate')) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'The selected affiliate does not exist.' },
      timestamp: Date.now()
    });
    return;
  }

  const updatedClient = { ...existingClient, ...updates } as typeof existingClient;
  const updatedUsers = users.map((u) => (u.id === clientId ? updatedClient : u));
  PracticeStore.saveUsers(updatedUsers);

  PracticeStore.logAction(
    session.userId,
    session.name,
    session.role,
    'UPDATE_PROFILE',
    `Updated profile for client ${updatedClient.name}.`
  );

  res.status(200).json({
    success: true,
    data: sanitizeUserProfile(updatedClient),
    timestamp: Date.now()
  });
});

// ============================================================================
// 4. PRACTITIONER CLINICAL NOTES (STRICTLY CONFIDENTIAL)
// ============================================================================

/**
 * GET /api/clients/:id/notes
 * Retrieves practitioner private clinical reflections.
 * CRITICAL RULE:
 * - Clients are STRICTLY FORBIDDEN from accessing clinical practitioner notes (403).
 * - Affiliates can only access notes for their assigned clients.
 * - Admins can view notes.
 */
apiRouter.get('/clients/:id/notes', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const clientId = req.params.id;

  if (session.role === 'client') {
    res.status(403).json({
      success: false,
      error: {
        code: 'PERMISSION_DENIED',
        message: 'Access denied: Practitioner clinical notes are confidential and cannot be accessed by clients.'
      },
      timestamp: Date.now()
    });
    return;
  }

  const auth = evaluateClientAccess(session, clientId);
  if (!auth.authorized) {
    res.status(auth.statusCode).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: auth.error! },
      timestamp: Date.now()
    });
    return;
  }

  const notes = PracticeStore.getNotes().filter((n) => n.clientId === clientId);
  res.status(200).json({
    success: true,
    data: notes,
    timestamp: Date.now()
  });
});

/**
 * POST /api/clients/:id/notes
 * Creates a practitioner private note.
 * - Client: 403 Forbidden.
 * - Affiliate: only for assigned client.
 * - Admin: allowed.
 */
apiRouter.post('/clients/:id/notes', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const clientId = req.params.id;

  if (session.role === 'client') {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'Clients cannot create practitioner notes.' },
      timestamp: Date.now()
    });
    return;
  }

  const auth = evaluateClientAccess(session, clientId);
  if (!auth.authorized) {
    res.status(auth.statusCode).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: auth.error! },
      timestamp: Date.now()
    });
    return;
  }

  const { note, tags, consultationId } = req.body || {};
  if (!note || typeof note !== 'string') {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Note text is required.' },
      timestamp: Date.now()
    });
    return;
  }

  const newNote: PractitionerNote = {
    id: `note-${Date.now()}`,
    clientId,
    authorId: session.userId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    text: note,
    isPrivate: true,
    category: (req.body?.category as any) || 'General'
  };

  const existingNotes = PracticeStore.getNotes();
  PracticeStore.saveNotes([newNote, ...existingNotes]);

  PracticeStore.logAction(
    session.userId,
    session.name,
    session.role,
    'ADD_PRACTITIONER_NOTE',
    `Added confidential clinical note for client ${clientId}.`
  );

  res.status(201).json({
    success: true,
    data: newNote,
    timestamp: Date.now()
  });
});

// ============================================================================
// 5. READING SUMMARIES
// ============================================================================

/**
 * GET /api/clients/:id/summaries
 * - Client: only summaries for themselves where isSharedWithClient === true.
 * - Affiliate: only for assigned clients.
 * - Admin: all.
 */
// Memory-backed summaries are development-only; live identity must never
// authorize a second publication authority outside persisted Firestore policy.
apiRouter.use(['/clients/:id/summaries', '/client/summaries'], (req, res, next) => {
  if (process.env.NODE_ENV !== 'production' && process.env.STUDIO_BACKEND_ENABLED !== 'true') { next(); return; }
  if (!['GET', 'POST'].includes(req.method)) {
    res.status(410).json({ success: false, error: { code: 'LEGACY_SUMMARIES_DISABLED', message: 'Use the protected Firestore summary workflow.' }, timestamp: Date.now() });
    return;
  }
  authenticateToken(req, res, error => {
    if (error) { next(error); return; }
    (req.method === 'POST' ? liveSummaryWrite(req, res) : liveSummaryList(req, res)).catch(next);
  });
});
const validId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
async function liveSummaryWrite(req: Request, res: Response) {
  const session = req.session!;
  const clientId = req.params.id;
  const body = req.body || {};
  const id = body.id || `sum-${Date.now()}`;
  if (!validId(clientId) || !validId(id) || !validId(body.bookingId) ||
      typeof body.isSharedWithClient !== 'boolean' ||
      !Array.isArray(body.suggestedContemplations || []) ||
      (body.suggestedContemplations || []).length > 20 ||
      (body.suggestedContemplations || []).some((v: unknown) => typeof v !== 'string' || v.length > 300) ||
      ['title','coreAstrologicalFocus','cartomancySpreads','reflectiveInsights'].some(key =>
        body[key] !== undefined && (typeof body[key] !== 'string' || body[key].length > ({title:200,coreAstrologicalFocus:5000,cartomancySpreads:10000,reflectiveInsights:10000} as Record<string,number>)[key]))) {
    res.status(400).json({success:false,error:{code:'INVALID_SUMMARY',message:'Invalid summary fields.'},timestamp:Date.now()}); return;
  }
  const { db } = getFirebaseAdminServices();
  const result = await db.runTransaction(async tx => {
    const ref = db.doc('readingSummaries/' + id);
    const [caller, client, booking, old] = await tx.getAll(db.doc('users/' + session.userId), db.doc('users/' + clientId), db.doc('bookings/' + body.bookingId), ref);
    const admin = session.role === 'admin';
    if (admin) await assertTransactionAdmin(db, tx, session.userId);
    if (!client.exists || client.get('role') !== 'client' || !booking.exists || booking.get('clientId') !== clientId ||
        (old.exists && (old.get('clientId') !== clientId || old.get('bookingId') !== body.bookingId)) ||
        (!admin && (session.role !== 'affiliate' || !caller.exists || !isActiveStatus(caller.get('activeStatus')) || caller.get('role') !== 'affiliate' ||
          !isActiveStatus(client.get('activeStatus')) || client.get('assignedAffiliateId') !== session.userId || booking.get('affiliateId') !== session.userId ||
          client.get('consentGiven') !== true || client.get('consentWithdrawn') === true ||
          (old.exists && old.get('authorId') !== session.userId) || body.approvedBy !== undefined ||
          (body.isSharedWithClient && effectivePractitionerPermissions(caller.get('permissions')).requireAdminSummaryReview)))) return null;
    const now = new Date().toISOString();
    const data = {
      id, clientId, bookingId: body.bookingId,
      authorId: old.exists ? old.get('authorId') : session.userId,
      authorName: old.exists ? old.get('authorName') || '' : session.name,
      createdAt: old.exists ? old.get('createdAt') : now, updatedAt: now,
      title: body.title || 'Consultation Summary', coreAstrologicalFocus: body.coreAstrologicalFocus || '',
      cartomancySpreads: body.cartomancySpreads || '', reflectiveInsights: body.reflectiveInsights || '',
      suggestedContemplations: body.suggestedContemplations || [], isSharedWithClient: body.isSharedWithClient,
      ...(body.isSharedWithClient ? {sharedAt:now} : {}),
      ...(admin && body.isSharedWithClient ? {approvedBy:session.userId} : {}),
    };
    tx.set(ref, data); // Replaces approval on every edit; only admin publication restores it.
    return data;
  });
  if (!result) { res.status(403).json({success:false,error:{code:'PERMISSION_DENIED',message:'Summary publication not authorized.'},timestamp:Date.now()}); return; }
  res.status(201).json({success:true,data:result,timestamp:Date.now()});
}
async function liveSummaryList(req: Request, res: Response) {
  const session = req.session!;
  const clientId = req.params.id || session.userId;
  if (!validId(clientId)) {
    res.status(400).json({success:false,error:{code:'INVALID_SUMMARY',message:'Invalid summary fields.'},timestamp:Date.now()}); return;
  }
  const { db } = getFirebaseAdminServices();
  const summaries = await db.runTransaction(async tx => {
    const target = await tx.get(db.doc('users/' + clientId));
    if (!target.exists || target.get('role') !== 'client' ||
        (session.role !== 'admin' && !(session.role === 'client' && session.userId === clientId) &&
          !(session.role === 'affiliate' && isActiveStatus(target.get('activeStatus')) && target.get('assignedAffiliateId') === session.userId &&
            target.get('consentGiven') === true && target.get('consentWithdrawn') !== true))) return null;
    const records = await tx.get(db.collection('readingSummaries').where('clientId', '==', clientId));
    const visible = [];
    for (const record of records.docs) {
      const data = record.data();
      if (session.role === 'admin' || (session.role === 'affiliate' && data.authorId === session.userId)) { visible.push(data); continue; }
      if (session.role !== 'client' || data.isSharedWithClient !== true) continue;
      if (typeof data.approvedBy === 'string' && data.approvedBy) { visible.push(data); continue; }
      if (typeof data.authorId !== 'string' || !/^[\w-]{1,128}$/.test(data.authorId)) continue;
      const author = await tx.get(db.doc('users/' + data.authorId));
      if (author.exists && author.get('role') === 'affiliate' &&
          !effectivePractitionerPermissions(author.get('permissions')).requireAdminSummaryReview) visible.push(data);
    }
    return visible;
  });
  if (!summaries) { res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: 'Summary access denied.' }, timestamp: Date.now() }); return; }
  res.json({ success: true, data: summaries, timestamp: Date.now() });
}
function legacySummaryVisible(summary: ReadingSummary) {
  const author = PracticeStore.getUsers().find(user => user.id === summary.authorId);
  return summary.isSharedWithClient && (!!summary.approvedBy ||
    (author?.role === 'affiliate' && !effectivePractitionerPermissions(author.permissions).requireAdminSummaryReview));
}

apiRouter.get('/clients/:id/summaries', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const clientId = req.params.id;

  const auth = evaluateClientAccess(session, clientId);
  if (!auth.authorized) {
    res.status(auth.statusCode).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: auth.error! },
      timestamp: Date.now()
    });
    return;
  }

  const allSummaries = PracticeStore.getSummaries().filter((s) => s.clientId === clientId);

  // If client, filter only summaries marked as shared with client
  const visibleSummaries =
    session.role === 'client' ? allSummaries.filter(legacySummaryVisible) : allSummaries;

  res.status(200).json({
    success: true,
    data: visibleSummaries,
    timestamp: Date.now()
  });
});

/**
 * POST /api/clients/:id/summaries
 * Creates or updates reading summary.
 * - Client: 403 Forbidden.
 * - Affiliate: only for assigned client.
 * - Admin: allowed.
 */
apiRouter.post('/clients/:id/summaries', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const clientId = req.params.id;

  if (session.role === 'client') {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'Clients cannot author reading summaries.' },
      timestamp: Date.now()
    });
    return;
  }

  const auth = evaluateClientAccess(session, clientId);
  if (!auth.authorized) {
    res.status(auth.statusCode).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: auth.error! },
      timestamp: Date.now()
    });
    return;
  }

  const body = req.body || {};
  const previous = PracticeStore.getSummaries().find(summary => summary.id === body.id);
  const practitioner = PracticeStore.getUsers().find(user => user.id === session.userId);
  if ((previous && (previous.clientId !== clientId || (session.role !== 'admin' && previous.authorId !== session.userId))) ||
      (session.role !== 'admin' && (body.approvedBy !== undefined ||
        (body.isSharedWithClient && effectivePractitionerPermissions(practitioner?.permissions).requireAdminSummaryReview)))) {
    res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: 'Administrator review required or summary ownership mismatch.' }, timestamp: Date.now() });
    return;
  }
  const newSummary: ReadingSummary = {
    id: body.id || `sum-${Date.now()}`,
    bookingId: body.bookingId || `book-${Date.now()}`,
    clientId,
    authorId: previous ? previous.authorId : session.userId,
    authorName: previous ? previous.authorName : session.name,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    title: body.title || body.serviceName || 'Consultation Summary',
    coreAstrologicalFocus: body.coreAstrologicalFocus || 'Sidereal Parashari Jyotish',
    cartomancySpreads: body.cartomancySpreads || '',
    reflectiveInsights: body.reflectiveInsights || body.remedialFocus || '',
    suggestedContemplations: Array.isArray(body.suggestedContemplations)
      ? body.suggestedContemplations
      : Array.isArray(body.keyObservations)
      ? body.keyObservations
      : [],
    ...(session.role === 'admin' && body.isSharedWithClient ? { approvedBy: session.userId } : {}),
    isSharedWithClient: !!body.isSharedWithClient,
    sharedAt: body.isSharedWithClient ? new Date().toISOString() : undefined
  };

  const existingSummaries = PracticeStore.getSummaries();
  PracticeStore.saveSummaries([newSummary, ...existingSummaries.filter((s) => s.id !== newSummary.id)]);

  PracticeStore.logAction(
    session.userId,
    session.name,
    session.role,
    'SAVE_READING_SUMMARY',
    `Saved reading summary ${newSummary.id} for client ${clientId} (shared: ${newSummary.isSharedWithClient}).`
  );

  res.status(201).json({
    success: true,
    data: newSummary,
    timestamp: Date.now()
  });
});

// ============================================================================
// 6. CONSENT MANAGEMENT
// ============================================================================

/**
 * GET /api/clients/:id/consent
 */
apiRouter.get('/clients/:id/consent', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const clientId = req.params.id;

  const auth = evaluateClientAccess(session, clientId);
  if (!auth.authorized) {
    res.status(auth.statusCode).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: auth.error! },
      timestamp: Date.now()
    });
    return;
  }

  const client = PracticeStore.getUsers().find((u) => u.id === clientId && u.role === 'client')!;
  res.status(200).json({
    success: true,
    data: {
      clientId,
      consentGiven: !!client.consentGiven,
      consentDate: client.consentDate || '',
      consentVersion: client.consentVersion || 'v2.4',
      withdrawn: !!client.consentWithdrawn
    },
    timestamp: Date.now()
  });
});

/**
 * POST /api/clients/:id/consent
 * Record or update informed consent.
 * - Client: only for own ID.
 * - Admin: allowed.
 */
apiRouter.post('/clients/:id/consent', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const clientId = req.params.id;

  if (session.role === 'client' && session.userId !== clientId) {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'You can only record consent for your own account.' },
      timestamp: Date.now()
    });
    return;
  }

  if (session.role === 'affiliate') {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'Practitioners cannot submit consent on behalf of clients.' },
      timestamp: Date.now()
    });
    return;
  }

  const users = PracticeStore.getUsers();
  const client = users.find((u) => u.id === clientId && u.role === 'client');
  if (!client) {
    res.status(404).json({
      success: false,
      error: { code: 'RESOURCE_NOT_FOUND', message: 'Client not found.' },
      timestamp: Date.now()
    });
    return;
  }

  const version = req.body?.version || 'v2.4';
  const updatedUsers = users.map((u) =>
    u.id === clientId
      ? {
          ...u,
          consentGiven: true,
          consentDate: new Date().toISOString().split('T')[0],
          consentVersion: version,
          consentWithdrawn: false
        }
      : u
  );
  PracticeStore.saveUsers(updatedUsers);

  PracticeStore.logAction(
    session.userId,
    session.name,
    session.role,
    'CONSENT_RECORDED',
    `Client ${clientId} provided informed consent (${version}).`
  );

  res.status(200).json({
    success: true,
    message: 'Informed consent recorded successfully.',
    timestamp: Date.now()
  });
});

/**
 * POST /api/clients/:id/consent/withdraw
 * Revokes informed consent.
 * - Client: only for own ID.
 * - Admin: allowed.
 */
apiRouter.post('/clients/:id/consent/withdraw', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const clientId = req.params.id;

  if (session.role === 'client' && session.userId !== clientId) {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'You can only withdraw consent for your own account.' },
      timestamp: Date.now()
    });
    return;
  }

  if (session.role === 'affiliate') {
    res.status(403).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: 'Practitioners cannot withdraw consent on behalf of clients.' },
      timestamp: Date.now()
    });
    return;
  }

  const users = PracticeStore.getUsers();
  const client = users.find((u) => u.id === clientId && u.role === 'client');
  if (!client) {
    res.status(404).json({
      success: false,
      error: { code: 'RESOURCE_NOT_FOUND', message: 'Client not found.' },
      timestamp: Date.now()
    });
    return;
  }

  const updatedUsers = users.map((u) =>
    u.id === clientId ? { ...u, consentGiven: false, consentWithdrawn: true } : u
  );
  PracticeStore.saveUsers(updatedUsers);

  PracticeStore.logAction(
    session.userId,
    session.name,
    session.role,
    'CONSENT_WITHDRAWN',
    `Client ${clientId} withdrew informed consent.`
  );

  res.status(200).json({
    success: true,
    message: 'Informed consent withdrawn.',
    timestamp: Date.now()
  });
});

// ============================================================================
// 6.5 CLIENT EXCLUSIVE PORTAL ENDPOINTS (/api/client/*)
// ============================================================================

/**
 * GET /api/client/profile
 * Returns authenticated client's own profile.
 */
apiRouter.get('/client/profile', requireClient, (req: Request, res: Response) => {
  const session = req.session!;
  const user = PracticeStore.getUsers().find((u) => u.id === session.userId);
  if (!user) {
    res.status(404).json({
      success: false,
      error: { code: 'RESOURCE_NOT_FOUND', message: 'Client profile not found.' },
      timestamp: Date.now()
    });
    return;
  }
  res.status(200).json({
    success: true,
    data: sanitizeUserProfile(user),
    timestamp: Date.now()
  });
});

/**
 * GET /api/client/bookings
 * Returns bookings belonging to the requesting client.
 */
apiRouter.get('/client/bookings', requireClient, (req: Request, res: Response) => {
  const session = req.session!;
  const bookings = PracticeStore.getBookings().filter((b) => b.clientId === session.userId);
  res.status(200).json({
    success: true,
    data: bookings,
    timestamp: Date.now()
  });
});

/**
 * GET /api/client/summaries
 * Returns reading summaries shared with the requesting client.
 */
apiRouter.get('/client/summaries', requireClient, (req: Request, res: Response) => {
  const session = req.session!;
  const summaries = PracticeStore.getSummaries().filter(
    (s: ReadingSummary) => s.clientId === session.userId && legacySummaryVisible(s)
  );
  res.status(200).json({
    success: true,
    data: summaries,
    timestamp: Date.now()
  });
});

// ============================================================================
// 7. ASTROLOGICAL CHART CALCULATION
// ============================================================================

/**
 * POST /api/charts/generate
 * Generates sidereal chart & constitutional analysis.
 * Authorization Rules:
 * - Client: Can ONLY calculate for their own profile (clientId === session.userId).
 * - Affiliate: Can ONLY calculate for assigned client AND requires informed consent.
 * - Admin: Allowed.
 */
apiRouter.post('/charts/generate', authenticateToken, (req: Request, res: Response) => {
  const session = req.session!;
  const { clientId } = req.body || {};

  if (!clientId || typeof clientId !== 'string') {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Client ID is required for chart calculation.' },
      timestamp: Date.now()
    });
    return;
  }

  // Evaluate access with consent check required
  const auth = evaluateClientAccess(session, clientId, { requireConsent: true });
  if (!auth.authorized) {
    res.status(auth.statusCode).json({
      success: false,
      error: { code: 'PERMISSION_DENIED', message: auth.error! },
      timestamp: Date.now()
    });
    return;
  }

  const targetClient = PracticeStore.getUsers().find((u) => u.id === clientId && u.role === 'client')!;

  const result = AstrologyCalculationProvider.calculateClientChart(targetClient, {
    id: session.userId,
    name: session.name,
    role: session.role
  });

  if (!result.success) {
    res.status(400).json({
      success: false,
      error: { code: 'CALCULATION_ERROR', message: result.error || 'Chart calculation failed.' },
      timestamp: Date.now()
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: result,
    timestamp: Date.now()
  });
});

// ============================================================================
// 8. PRACTITIONER (AFFILIATE) EXCLUSIVE ENDPOINTS
// ============================================================================

/**
 * GET /api/affiliate/clients
 * Returns ONLY clients assigned to the requesting affiliate.
 */
apiRouter.get(
  '/affiliate/clients',
  authenticateToken,
  requireRole('affiliate'),
  (req: Request, res: Response) => {
    const session = req.session!;
    const users = PracticeStore.getUsers();
    const assignedClients = users
      .filter((u) => u.role === 'client' && u.assignedAffiliateId === session.userId)
      .map(sanitizeUserProfile);

    res.status(200).json({
      success: true,
      data: assignedClients,
      timestamp: Date.now()
    });
  }
);

/**
 * GET /api/affiliate/payouts
 * Returns ONLY payouts belonging to the requesting affiliate.
 */
apiRouter.get(
  '/affiliate/payouts',
  authenticateToken,
  requireRole('affiliate'),
  (req: Request, res: Response) => {
    const session = req.session!;
    const allPayouts = PracticeStore.getPayouts();
    const myPayouts = allPayouts.filter((p) => p.affiliateId === session.userId);

    res.status(200).json({
      success: true,
      data: myPayouts,
      timestamp: Date.now()
    });
  }
);

// ============================================================================
// 9. ADMINISTRATIVE EXCLUSIVE ENDPOINTS (/api/admin/*)
// ============================================================================

/**
 * GET /api/admin/audit-logs
 * Restricted to administrators only.
 */
apiRouter.get(
  '/admin/audit-logs',
  authenticateToken,
  requireRole('admin'),
  (_req: Request, res: Response) => {
    const logs = PracticeStore.getAuditLogs();
    res.status(200).json({
      success: true,
      data: logs,
      timestamp: Date.now()
    });
  }
);

/**
 * GET /api/admin/payouts
 * Restricted to administrators only. Returns all platform payouts.
 */
apiRouter.get(
  '/admin/payouts',
  authenticateToken,
  requireRole('admin'),
  (_req: Request, res: Response) => {
    const payouts = PracticeStore.getPayouts();
    res.status(200).json({
      success: true,
      data: payouts,
      timestamp: Date.now()
    });
  }
);

/**
 * GET /api/admin/users
 * Restricted to administrators only. Returns all platform users.
 */
apiRouter.get(
  '/admin/users',
  authenticateToken,
  requireRole('admin'),
  (req: Request, res: Response) => {
    const filterRole = req.query.role as any;
    let users = PracticeStore.getUsers();
    if (filterRole) {
      users = users.filter((u) => u.role === filterRole);
    }
    res.status(200).json({
      success: true,
      data: users.map(sanitizeUserProfile),
      timestamp: Date.now()
    });
  }
);

/**
 * PATCH /api/admin/users/:id/status
 * Updates user activeStatus (e.g. active, suspended, deactivated).
 */
apiRouter.patch(
  '/admin/users/:id/status',
  authenticateToken,
  requireRole('admin'),
  (req: Request, res: Response) => {
    const session = req.session!;
    const targetUserId = req.params.id;
    const { activeStatus, deactivationReason } = req.body || {};

    if (!['active', 'suspended', 'deactivated', 'pending'].includes(activeStatus)) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid activeStatus value.' },
        timestamp: Date.now()
      });
      return;
    }

    const users = PracticeStore.getUsers();
    const user = users.find((u) => u.id === targetUserId);
    if (!user) {
      res.status(404).json({
        success: false,
        error: { code: 'RESOURCE_NOT_FOUND', message: 'User not found.' },
        timestamp: Date.now()
      });
      return;
    }

    const updatedUsers = users.map((u) =>
      u.id === targetUserId
        ? {
            ...u,
            activeStatus,
            deactivationReason: deactivationReason || u.deactivationReason,
            deactivatedAt: activeStatus === 'deactivated' ? new Date().toISOString() : undefined
          }
        : u
    );
    PracticeStore.saveUsers(updatedUsers);

    // If deactivated or suspended, revoke all active sessions for this user
    if (activeStatus === 'deactivated' || activeStatus === 'suspended') {
      ServerSessionStore.revokeAllUserSessions(targetUserId);
    }

    PracticeStore.logAction(
      session.userId,
      session.name,
      'admin',
      'USER_STATUS_UPDATED',
      `Updated user ${targetUserId} status to ${activeStatus}.`
    );

    res.status(200).json({
      success: true,
      message: `User status changed to ${activeStatus}.`,
      timestamp: Date.now()
    });
  }
);

/**
 * POST /api/admin/assign
 * Assigns client to an affiliate practitioner.
 */
apiRouter.post(
  '/admin/assign',
  authenticateToken,
  requireRole('admin'),
  (req: Request, res: Response) => {
    const session = req.session!;
    const { clientId, affiliateId } = req.body || {};

    if (!clientId || !affiliateId) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Both clientId and affiliateId are required.' },
        timestamp: Date.now()
      });
      return;
    }

    const users = PracticeStore.getUsers();
    const client = users.find((u) => u.id === clientId && u.role === 'client');
    const affiliate = users.find((u) => u.id === affiliateId && u.role === 'affiliate');

    if (!client) {
      res.status(404).json({
        success: false,
        error: { code: 'RESOURCE_NOT_FOUND', message: 'Client not found.' },
        timestamp: Date.now()
      });
      return;
    }

    if (!affiliate) {
      res.status(404).json({
        success: false,
        error: { code: 'RESOURCE_NOT_FOUND', message: 'Affiliate practitioner not found.' },
        timestamp: Date.now()
      });
      return;
    }

    const updatedUsers = users.map((u) =>
      u.id === clientId ? { ...u, assignedAffiliateId: affiliateId } : u
    );
    PracticeStore.saveUsers(updatedUsers);

    PracticeStore.logAction(
      session.userId,
      session.name,
      'admin',
      'CLIENT_ASSIGNED',
      `Assigned client ${client.name} (${clientId}) to practitioner ${affiliate.name} (${affiliateId}).`
    );

    res.status(200).json({
      success: true,
      message: `Client ${client.name} successfully assigned to ${affiliate.name}.`,
      timestamp: Date.now()
    });
  }
);

/**
 * GET /api/admin/settings
 * Read practice settings. (Public read also available via /api/settings)
 */
apiRouter.get('/settings', async (_req: Request, res: Response) => {
  if (process.env.STUDIO_BACKEND_ENABLED === 'true') {
    try {
      const record = await readAdminResource(getFirebaseAdminServices().db, 'settings');
      record.value = publicAdminProjection('settings', record.value);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, data: record.value, timestamp: Date.now() });
    } catch { res.status(503).json({ success: false, error: { code: 'UNAVAILABLE', message: 'Shared settings unavailable.' }, timestamp: Date.now() }); }
    return;
  }
  const settings = PracticeStore.getSettings();
  res.status(200).json({
    success: true,
    data: settings,
    timestamp: Date.now()
  });
});

/**
 * PUT /api/admin/settings
 * Updates practice website settings.
 */
apiRouter.put(
  '/admin/settings',
  authenticateToken,
  requireRole('admin'),
  (req: Request, res: Response) => {
    const session = req.session!;
    const updates = req.body || {};

    const current = PracticeStore.getSettings();
    const newSettings: WebsiteSettings = { ...current, ...updates };
    PracticeStore.saveSettings(newSettings);

    PracticeStore.logAction(
      session.userId,
      session.name,
      'admin',
      'SETTINGS_UPDATED',
      'Admin updated practice website settings.'
    );

    res.status(200).json({
      success: true,
      data: newSettings,
      timestamp: Date.now()
    });
  }
);

/**
 * GET /api/services
 * Publicly accessible list of active services.
 */
apiRouter.get('/services', async (_req: Request, res: Response) => {
  if (process.env.STUDIO_BACKEND_ENABLED === 'true') {
    try {
      const record = await readAdminResource(getFirebaseAdminServices().db, 'services');
      record.value = publicAdminProjection('services', record.value);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, data: record.value, timestamp: Date.now() });
    } catch { res.status(503).json({ success: false, error: { code: 'UNAVAILABLE', message: 'Shared services unavailable.' }, timestamp: Date.now() }); }
    return;
  }
  const services = PracticeStore.getServices();
  res.status(200).json({
    success: true,
    data: services,
    timestamp: Date.now()
  });
});

/**
 * POST /api/admin/services
 * Creates a new service plan.
 */
apiRouter.post(
  '/admin/services',
  authenticateToken,
  requireRole('admin'),
  (req: Request, res: Response) => {
    const session = req.session!;
    const body = req.body || {};
    const allowedCodes = ['M+A', 'M+C', 'M+A+C'];
    const price = Number(body.price);
    const durationMinutes = Number(body.durationMinutes);

    if (typeof body.name !== 'string' || !body.name.trim() ||
        !Number.isFinite(price) || price <= 0 ||
        !Number.isInteger(durationMinutes) || durationMinutes <= 0 || durationMinutes > 1440 ||
        (body.code !== undefined && !allowedCodes.includes(body.code)) ||
        (body.currency !== undefined && (typeof body.currency !== 'string' || !/^[A-Z]{3}$/.test(body.currency)))) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Provide a valid service name, positive price, duration, service code, and currency.' },
        timestamp: Date.now()
      });
      return;
    }

    const newService: ServicePlan = {
      id: `service-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      code: body.code || 'M+A',
      name: body.name.trim().slice(0, 160),
      shortDesc: typeof body.shortDesc === 'string' ? body.shortDesc.trim().slice(0, 500) : '',
      fullDesc: typeof body.fullDesc === 'string' ? body.fullDesc.trim().slice(0, 10000) : '',
      duration: `${durationMinutes} min`,
      durationMinutes,
      price,
      currency: body.currency || 'USD',
      includes: Array.isArray(body.includes) ? body.includes.filter((item: unknown) => typeof item === 'string').slice(0, 30) : [],
      preparationInstructions: typeof body.preparationInstructions === 'string' ? body.preparationInstructions.trim().slice(0, 3000) : '',
      isActive: body.isActive !== undefined ? body.isActive === true : true
    };

    const currentServices = PracticeStore.getServices();
    PracticeStore.saveServices([...currentServices, newService]);

    PracticeStore.logAction(
      session.userId,
      session.name,
      'admin',
      'SERVICE_CREATED',
      `Admin created service ${newService.name} (${newService.currency} ${newService.price}).`
    );

    res.status(201).json({
      success: true,
      data: newService,
      timestamp: Date.now()
    });
  }
);

/**
 * PATCH /api/admin/services/:id
 * Updates pricing, duration, or active toggle on an existing service.
 */
apiRouter.patch(
  '/admin/services/:id',
  authenticateToken,
  requireRole('admin'),
  (req: Request, res: Response) => {
    const session = req.session!;
    const serviceId = req.params.id;
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const allowedFields = [
      'code', 'name', 'shortDesc', 'fullDesc', 'durationMinutes',
      'price', 'currency', 'includes', 'preparationInstructions', 'isActive'
    ];
    const updates: Record<string, unknown> = {};
    for (const key of allowedFields) {
      if (Object.prototype.hasOwnProperty.call(body, key)) updates[key] = body[key];
    }

    const allowedCodes = ['M+A', 'M+C', 'M+A+C'];
    if (updates.code !== undefined && !allowedCodes.includes(String(updates.code))) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid service code.' },
        timestamp: Date.now()
      });
      return;
    }
    if (updates.name !== undefined && (typeof updates.name !== 'string' || !updates.name.trim() || updates.name.length > 160)) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Service name must be between 1 and 160 characters.' },
        timestamp: Date.now()
      });
      return;
    }
    if (updates.price !== undefined && (typeof updates.price !== 'number' || !Number.isFinite(updates.price) || updates.price <= 0)) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Price must be a positive number.' },
        timestamp: Date.now()
      });
      return;
    }
    if (updates.durationMinutes !== undefined &&
        (typeof updates.durationMinutes !== 'number' || !Number.isInteger(updates.durationMinutes) || updates.durationMinutes <= 0 || updates.durationMinutes > 1440)) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Duration must be a positive whole number of minutes, up to 1440.' },
        timestamp: Date.now()
      });
      return;
    }
    if (updates.currency !== undefined && (typeof updates.currency !== 'string' || !/^[A-Z]{3}$/.test(updates.currency))) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Currency must be a three-letter uppercase code.' },
        timestamp: Date.now()
      });
      return;
    }
    if (updates.includes !== undefined && (!Array.isArray(updates.includes) || !updates.includes.every((item) => typeof item === 'string'))) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Service inclusions must be a list of text values.' },
        timestamp: Date.now()
      });
      return;
    }
    if (updates.isActive !== undefined && typeof updates.isActive !== 'boolean') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'isActive must be a boolean.' },
        timestamp: Date.now()
      });
      return;
    }

    const updated = PracticeStore.updateService(serviceId, updates as Partial<ServicePlan>);
    if (!updated) {
      res.status(404).json({
        success: false,
        error: { code: 'RESOURCE_NOT_FOUND', message: 'Service not found.' },
        timestamp: Date.now()
      });
      return;
    }

    PracticeStore.logAction(
      session.userId,
      session.name,
      'admin',
      'SERVICE_UPDATED',
      `Admin updated service ${serviceId}.`
    );

    res.status(200).json({
      success: true,
      data: updated,
      timestamp: Date.now()
    });
  }
);
