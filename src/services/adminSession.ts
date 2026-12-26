import { sessionVerificationFailure } from './studio/signInDiagnostics';
/** Framework-independent access state machine. Only a trusted API can grant access. */
export interface Identity {
  uid: string;
  email: string;
  name: string;
}
export type AccessState =
  | {
      phase: "signed_out" | "signing_out" | "checking" | "offline" | "denied" | "error";
      message?: string;
    }
  | { phase: "authorized"; user: Identity };
export interface SessionDependencies {
  verify: (uid: string) => Promise<{ uid: string; authorized: boolean }>;
  signOut: () => Promise<void>;
  online: () => boolean;
  emit: (state: AccessState) => void;
}
export class StudioSession {
  private identity: Identity | null = null;
  private version = 0;
  private authorizedUid: string | null = null;
  private stopped = false;
  private signedOutLocally = false;
  private signingOut = false;
  private pendingVerification: { uid: string; promise: Promise<void> } | null = null;
  constructor(private deps: SessionDependencies) {}
  identityChanged(identity: Identity | null) {
    if (this.stopped || this.signedOutLocally) return;
    if (identity?.uid !== this.identity?.uid) this.authorizedUid = null;
    this.identity = identity;
    void this.recheck();
  }
  invalidate() {
    this.authorizedUid = null;
    void this.recheck(true);
  }
  allowSignIn() {
    if (this.signingOut) return false;
    this.signedOutLocally = false;
    return true;
  }
  async recheck(force = false) {
    if (this.stopped || this.signedOutLocally) return;
    const identity = this.identity;
    // Coalesce same-identity checks before advancing the generation. Advancing
    // first lets focus/visibility events invalidate the in-flight login check,
    // leaving the access screen stuck in "checking" until another retry.
    if (!force && identity && this.pendingVerification?.uid === identity.uid)
      return this.pendingVerification.promise;
    const version = ++this.version;
    if (!identity) {
      this.authorizedUid = null;
      this.deps.emit({ phase: "signed_out" });
      return;
    }
    if (!this.deps.online()) {
      this.authorizedUid = null;
      this.deps.emit({
        phase: "offline",
        message:
          "Reconnect to verify administrator access. No offline booking writes are available.",
      });
      return;
    }
    if (this.authorizedUid !== identity.uid)
      this.deps.emit({ phase: "checking" });
    const verification = (async () => {
    try {
      const session = await this.deps.verify(identity.uid);
      if (this.stopped || version !== this.version) return;
      if (
        !session ||
        session.authorized !== true ||
        session.uid !== identity.uid
      ) {
        throw Object.assign(
          new Error("Administrator access could not be verified."),
          { status: 403 },
        );
      }
      this.authorizedUid = identity.uid;
      this.deps.emit({ phase: "authorized", user: identity });
    } catch (error) {
      if (this.stopped || version !== this.version) return;
      const status = (error as { status?: number })?.status;
      this.authorizedUid = null;
      const denied = status === 401 || status === 403;
      this.deps.emit({
        phase: denied ? "denied" : "error",
        message: denied
          ? "Administrator access was denied or revoked. Sign out and contact the owner."
          : sessionVerificationFailure(error),
      });
      // Never expose a new sign-in form while old SDK/token cleanup can still
      // clear a newly signed-in identity. Private UI stays locked immediately.
      if (denied) {
        this.signedOutLocally = true;
        this.identity = null;
        this.signingOut = true;
        this.deps.emit({ phase: "signing_out" });
        try {
          await this.deps.signOut();
        } catch {
          /* workspace stays locked */
        } finally {
          this.signingOut = false;
        }
        if (!this.stopped && version === this.version)
          this.deps.emit({ phase: "denied", message: "Administrator access was denied or revoked. Sign out and contact the owner." });
      }
    }
    })();
    this.pendingVerification = { uid: identity.uid, promise: verification };
    try { await verification; } finally {
      if (this.pendingVerification?.promise === verification) this.pendingVerification = null;
    }
  }
  async signOut() {
    if (this.signingOut) return;
    ++this.version;
    this.authorizedUid = null;
    this.identity = null;
    this.signedOutLocally = true;
    this.signingOut = true;
    this.deps.emit({ phase: "signing_out" });
    let message: string | undefined;
    try {
      await this.deps.signOut();
    } catch {
      message = "Sign-out could not complete. Retry sign-out; the workspace remains locked.";
    } finally {
      this.signingOut = false;
    }
    if (!this.stopped) this.deps.emit({ phase: "signed_out", ...(message ? { message } : {}) });
  }

  stop() {
    this.stopped = true;
    ++this.version;
    this.identity = null;
  }
}
