/**
 * Server-Side Session & Access Token Store
 *
 * Implements cryptographically secure, unpredictable server session tokens.
 * Identity and roles are derived strictly from validated server session records.
 * Provides session lifecycle management, token invalidation, and expiration enforcement.
 */

import { randomBytes } from 'crypto';
import { UserRole, UserProfile } from '../types/practice';

export interface ServerSession {
  token: string;
  userId: string;
  role: UserRole;
  email: string;
  name: string;
  createdAt: number;
  expiresAt: number;
  lastAccessedAt: number;
}

export class ServerSessionStore {
  // In-memory server session map: token -> ServerSession
  private static sessions = new Map<string, ServerSession>();

  // Default TTL: 24 hours (in milliseconds)
  public static readonly DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

  /**
   * Generates a cryptographically secure 256-bit token.
   */
  public static generateToken(): string {
    return randomBytes(32).toString('hex');
  }

  /**
   * Creates and stores a new validated server session for an authenticated user.
   */
  public static createSession(
    user: UserProfile,
    ttlMs: number = ServerSessionStore.DEFAULT_TTL_MS
  ): ServerSession {
    const token = this.generateToken();
    const now = Date.now();

    const session: ServerSession = {
      token,
      userId: user.id,
      role: user.role,
      email: user.email.toLowerCase().trim(),
      name: user.name,
      createdAt: now,
      expiresAt: now + ttlMs,
      lastAccessedAt: now
    };

    this.sessions.set(token, session);
    return session;
  }

  /**
   * Validates and retrieves a session by its token.
   * Enforces expiration: expired tokens are immediately purged and return null.
   */
  public static getSession(token: string | null | undefined): ServerSession | null {
    if (!token || typeof token !== 'string') {
      return null;
    }

    const cleanToken = token.trim();
    if (!cleanToken) {
      return null;
    }

    const session = this.sessions.get(cleanToken);
    if (!session) {
      return null;
    }

    // Check expiration
    if (Date.now() > session.expiresAt) {
      this.sessions.delete(cleanToken);
      return null;
    }

    // Update last accessed timestamp
    session.lastAccessedAt = Date.now();
    return session;
  }

  /**
   * Revokes (invalidates) a session token on logout.
   */
  public static revokeSession(token: string | null | undefined): boolean {
    if (!token) return false;
    return this.sessions.delete(token.trim());
  }

  /**
   * Revokes all active sessions for a given user (e.g. after password change or account deactivation).
   */
  public static revokeAllUserSessions(userId: string): number {
    let count = 0;
    for (const [token, session] of this.sessions.entries()) {
      if (session.userId === userId) {
        this.sessions.delete(token);
        count++;
      }
    }
    return count;
  }

  /**
   * Returns count of active valid sessions.
   */
  public static getActiveSessionCount(): number {
    const now = Date.now();
    let count = 0;
    for (const [token, session] of this.sessions.entries()) {
      if (now <= session.expiresAt) {
        count++;
      } else {
        this.sessions.delete(token);
      }
    }
    return count;
  }

  /**
   * Clears all sessions (used for test isolation).
   */
  public static clearAllSessions(): void {
    this.sessions.clear();
  }
}
