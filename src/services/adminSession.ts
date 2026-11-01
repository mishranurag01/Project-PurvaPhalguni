/** Framework-independent access state machine. Only a trusted API can grant access. */
export interface Identity {
  uid: string;
  email: string;
  name: string;
}
export type AccessState =
  | {
      phase: "signed_out" | "checking" | "offline" | "denied" | "error";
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
  constructor(private deps: SessionDependencies) {}
  identityChanged(identity: Identity | null) {
    if (this.stopped || this.signedOutLocally) return;
    if (identity?.uid !== this.identity?.uid) this.authorizedUid = null;
    this.identity = identity;
    void this.recheck();
  }
  invalidate() {
    this.authorizedUid = null;
    void this.recheck();
  }
  allowSignIn() {
    this.signedOutLocally = false;
  }
  async recheck() {
    const version = ++this.version;
    if (this.stopped || this.signedOutLocally) return;
    const identity = this.identity;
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
          : "The trusted backend could not verify access. Check the connection and retry.",
      });
      // Keep the locked error visible; sign-out clears the SDK session without
      // ever restoring the protected component tree if local sign-out fails.
      if (denied) {
        this.signedOutLocally = true;
        this.identity = null;
        try {
          await this.deps.signOut();
        } catch {
          /* workspace stays locked */
        }
      }
    }
  }
  async signOut() {
    ++this.version;
    this.authorizedUid = null;
    this.identity = null;
    this.signedOutLocally = true;
    this.deps.emit({ phase: "signed_out" });
    try {
      await this.deps.signOut();
    } catch {
      if (!this.stopped)
        this.deps.emit({
          phase: "signed_out",
          message:
            "Sign-out could not complete. Retry sign-out; the workspace remains locked.",
        });
    }
  }
  stop() {
    this.stopped = true;
    ++this.version;
    this.identity = null;
  }
}
