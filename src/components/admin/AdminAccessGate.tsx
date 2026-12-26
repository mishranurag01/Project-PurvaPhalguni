import { WorkspaceState } from "./WorkspaceState";
import { RenderWakeControl } from '../../../studio/src/RenderWakeControl';
import { wakeRender } from '../../services/renderWake';
import { appHref } from '../../shared/appNavigation';
import { requireAdminContract } from '../../shared/adminContract';
import { isActiveAdminMembership, isActiveStatus } from '../../shared/accountStatus';
import React, { useEffect, useRef, useState } from "react";
import {
  browserLocalPersistence,
  onIdTokenChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../../services/firebase";
import {
  onStudioAuthorizationFailure,
  onStudioSessionConnectionProgress,
  studioRequest,
} from "../../services/studio/studioApi";
import {
  StudioSession,
  type AccessState,
  type Identity,
} from "../../services/adminSession";
import { firebaseSignInFailure } from "../../services/studio/signInDiagnostics";

export function AccessScreen({
  state,
  onSignIn,
  onRetry,
  onSignOut,
}: {
  state: Exclude<AccessState, { phase: "authorized" }>;
  onSignIn: (email: string, password: string) => Promise<void>;
  onRetry: () => void;
  onSignOut: () => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [signInProgress, setSignInProgress] = useState<"authenticating" | "backend" | null>(null);
  const [error, setError] = useState("");
  const [connectionStage, setConnectionStage] = useState<"connecting" | "waking" | "awake">("connecting");
  const [waitSeconds, setWaitSeconds] = useState(0);
  useEffect(() => {
    if (state.phase !== "checking") {
      setWaitSeconds(0);
      setConnectionStage("connecting");
      return;
    }
    const startedAt = Date.now();
    setWaitSeconds(0);
    setConnectionStage("connecting");
    const stopProgress = onStudioSessionConnectionProgress(setConnectionStage);
    const timer = window.setInterval(() => {
      setWaitSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => {
      window.clearInterval(timer);
      stopProgress();
    };
  }, [state.phase]);
  const connectionMessage = connectionStage === "awake"
    ? "Render is awake. Moving ahead with your secure administrator session…"
    : waitSeconds >= 20
      ? "Render is waking up. Please keep this screen open; we will continue automatically."
      : connectionStage === "waking" || waitSeconds >= 4
        ? "Render may be sleeping. Sending the session request to wake it…"
        : "Checking your administrator session and Render availability…";
  const elapsedLabel = `Waiting ${String(Math.floor(waitSeconds / 60)).padStart(2, "0")}:${String(waitSeconds % 60).padStart(2, "0")}`;
  return (
    <main className="access-screen">
      <div className="access-shell">
        <aside className="access-brand-panel" aria-label="PurvaPhalguni Studio">
          <div className="access-brand-top">
            <span className="access-brand-lockup"><span className="access-wordmark">Purvaphalguni</span><span className="access-studio-word">Studio</span></span>
            <RenderWakeControl />
          </div>
          <div className="access-orbit-art" aria-hidden="true">
            <span /><span /><span /><span /><i />
          </div>
          <div className="access-brand-bottom">
            <p className="eyebrow">Private Practice Studio</p>
          </div>
        </aside>

        <section className="access-card" aria-label="Administrator sign-in">
          <div className="access-form-content">
            <p className="eyebrow">Administration</p>
            <h1>Welcome back</h1>
            <p className="muted">Your private practice workspace.</p>

            {state.phase === "checking" || state.phase === "signing_out" ? (
              <div className="studio-connection-progress" role="status" aria-live="polite" aria-atomic="true">
                <p>{state.phase === "signing_out" ? "Signing out securely…" : signInProgress === "authenticating" ? "Firebase is securely authenticating you…" : signInProgress === "backend" ? "Firebase authentication complete. Connecting to the Studio backend automatically…" : connectionMessage}</p>
                {state.phase === "checking" && <p className="muted">{elapsedLabel} · Keep this screen open; no need to sign in again.</p>}
              </div>
            ) : (
              <>
                {state.phase === "denied" ? <WorkspaceState kind="permission" title="Administrator access required">{state.message || "Sign in with an authorized administrator account to continue."}</WorkspaceState> : state.message && <p role="alert">{state.message}</p>}
                {(state.phase === "signed_out" || state.phase === "denied") && (
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault();
                      if (busy) return;
                      setBusy(true);
                      setSignInProgress("authenticating");
                      setError("");
                      try {
                        await onSignIn(email, password);
                        setSignInProgress("backend");
                        setPassword("");
                        setPasswordVisible(false);
                      } catch (signInError) {
                        setSignInProgress(null);
                        const authErrorCode = typeof (signInError as { code?: unknown })?.code === "string"
                          ? (signInError as { code: string }).code : "unknown";
                        const runtime = {
                          stage: "firebase-password-auth",
                          code: authErrorCode,
                          projectId: auth.app.options.projectId || "missing",
                          authDomain: auth.app.options.authDomain || "missing",
                          buildId: import.meta.env?.VITE_STUDIO_BUILD_ID || "unknown",
                          timestamp: new Date().toISOString(),
                        };
                        // Never log credentials, email addresses, tokens or user data.
                        console.error("[PurvaPhalguni Studio sign-in diagnostic]", runtime);
                        setError(`${firebaseSignInFailure(signInError)}\\nDiagnostic: ${authErrorCode} · project ${runtime.projectId} · build ${runtime.buildId}`);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <label>
                      Email
                      <div>
                        <input
                          type="email"
                          autoComplete="username"
                          required
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          placeholder="admin@purvaphalguni.com"
                        />
                      </div>
                    </label>
                    <label>
                      Password
                      <div style={{ position: "relative" }}>
                        <input
                          id="studio-admin-password"
                          type={passwordVisible ? "text" : "password"}
                          autoComplete="current-password"
                          required
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          placeholder="Enter your password"
                          style={{ paddingRight: "3rem" }}
                        />
                        <button
                          type="button"
                          aria-label={passwordVisible ? "Hide password" : "Show password"}
                          aria-pressed={passwordVisible}
                          aria-controls="studio-admin-password"
                          title={passwordVisible ? "Hide password" : "Show password"}
                          disabled={busy}
                          onClick={() => setPasswordVisible((visible) => !visible)}
                        >
                          {passwordVisible ? (
                            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                              <path d="m3 3 18 18" />
                              <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                              <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16.8 16.8 0 0 1-4.1 4.8" />
                              <path d="M6.6 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7a10.5 10.5 0 0 0 4-.8" />
                            </svg>
                          ) : (
                            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          )}
                        </button>
                      </div>
                    </label>
                    {error && <p role="alert">{error}</p>}
                    <button className="gold-button" disabled={busy} type="submit">
                      {busy ? "Signing in…" : "Sign in to administration"}
                    </button>
                  </form>
                )}
                {(state.phase === "offline" || state.phase === "error") && (
                  <button type="button" onClick={onRetry}>Retry verification</button>
                )}
                <button type="button" className="quiet" onClick={() => void onSignOut()}>
                  Sign out &amp; clear session
                </button>
              </>
            )}
          </div>
          <p className="fine-print">
            Verified by trusted backend · Offline writes unavailable
          </p>
        </section>
      </div>
    </main>
  );
}
export function AuthGate({
  children,
}: {
  children: (user: Identity, onSignOut: () => Promise<void>) => React.ReactNode;
}) {
  const [state, setState] = useState<AccessState>({ phase: "checking" });
  const controller = useRef<StudioSession | null>(null);
  useEffect(() => {
    const session = new StudioSession({
      verify: async (uid) => {
        if (auth.currentUser?.uid !== uid)
          throw Object.assign(new Error("Identity changed."), { status: 401 });
        // Wait for the shared Render wake check before asking the backend to authorize this session.
        // A failed health probe does not block authorization; the session request remains authoritative.
        await wakeRender();
        const response = await studioRequest<{ uid: string; authorized: boolean; adminContract: number }>("session");
        requireAdminContract(response.adminContract);
        return response;
      },
      signOut: async () => {
        try { await (await import('../../services/studio/pushNotifications')).disableStudioPush(); } catch { /* access remains locked; local token deletion is attempted */ }
        await signOut(auth);
        window.location.replace(appHref('/'));
      },
      online: () => navigator.onLine,
      emit: setState,
    });
    controller.current = session;
    let stopAdmin = () => {};
    let stopProfile = () => {};
    const stopAuth = onIdTokenChanged(auth, (user) => {
      stopAdmin();
      stopProfile();
      session.identityChanged(
        user
          ? {
              uid: user.uid,
              email: user.email || "",
              name: user.displayName || "Administrator",
            }
          : null,
      );
      if (user) {
        stopAdmin = onSnapshot(
          doc(db, "admins", user.uid),
          (snapshot) => {
            if (
              !snapshot.metadata.fromCache &&
              (!snapshot.exists() ||
                !isActiveAdminMembership(snapshot.data()))
            )
              session.invalidate();
          },
          () => session.invalidate(),
        );
        stopProfile = onSnapshot(
          doc(db, "users", user.uid),
          (snapshot) => {
            if (
              !snapshot.metadata.fromCache &&
              snapshot.exists() &&
              !isActiveStatus(snapshot.get('activeStatus'))
            )
              session.invalidate();
          },
          () => session.invalidate(),
        );
      }
    });
    const recheck = () => void session.recheck();
    const visible = () => {
      if (document.visibilityState === "visible") recheck();
    };
    const stopFailure = onStudioAuthorizationFailure(() =>
      session.invalidate(),
    );
    window.addEventListener("online", recheck);
    window.addEventListener("offline", recheck);
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", visible);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") recheck();
    }, 60000);
    return () => {
      session.stop();
      stopAuth();
      stopAdmin();
      stopProfile();
      stopFailure();
      clearInterval(interval);
      window.removeEventListener("online", recheck);
      window.removeEventListener("offline", recheck);
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  const pushUid = state.phase === 'authorized' ? state.user.uid : '';
  useEffect(() => {
    if (!pushUid) return;
    let cancelled = false;
    let stop = () => {};
    void import('../../services/studio/pushNotifications').then(module => {
      if (!cancelled) stop = module.startStudioPushLifecycle(pushUid);
    });
    return () => { cancelled = true; stop(); };
  }, [pushUid]);
  const logout = async () => {
    await controller.current?.signOut();
  };
  if (state.phase === "authorized")
    return (
      <React.Fragment key={state.user.uid}>
        {children(state.user, logout)}
      </React.Fragment>
    );
  return (
    <AccessScreen
      state={state}
      onRetry={() => void controller.current?.recheck()}
      onSignOut={logout}
      onSignIn={async (email, password) => {
        if (controller.current?.allowSignIn() === false) throw new Error("Sign-out is still completing.");
        await setPersistence(auth, browserLocalPersistence);
        const result = await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password,
        );
        // onIdTokenChanged is the single source of truth for session verification.
        void result;
      }}
    />
  );
}
