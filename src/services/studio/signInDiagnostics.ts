function firebaseCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^auth\/[a-z-]+$/.test(code) ? code : undefined;
}

/** Present actionable, non-secret Firebase failures without hiding the auth stage. */
export function firebaseSignInFailure(error: unknown): string {
  switch (firebaseCode(error)) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Email or password was not accepted.';
    case 'auth/network-request-failed':
      return 'Firebase Authentication could not be reached. Check your connection and Firebase authDomain.';
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid':
      return 'Firebase rejected the Studio API key. The release must use the approved public STUDIO_FIREBASE_CONFIG_JSON.';
    case 'auth/unauthorized-domain':
      return 'Firebase Authentication rejected this Studio host. Add the exact Studio hostname to the Firebase authorized domains.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is disabled for this Firebase project. Enable the approved sign-in provider in Firebase Authentication.';
    case 'auth/user-disabled':
      return 'Firebase has disabled this account. Contact the project administrator.';
    case 'auth/too-many-requests':
      return 'Too many sign-in attempts. Wait a while, then try again.';
    default: {
      const code = firebaseCode(error);
      return code
        ? `Firebase sign-in failed (${code}). Check the Firebase project and browser network errors.`
        : 'Firebase sign-in could not be completed. Check the connection and Firebase project configuration.';
    }
  }
}

/** Differentiate a rejected identity from an unreachable/unconfigured session API. */
export function sessionVerificationFailure(error: unknown): string {
  const status = (error as { status?: unknown } | null)?.status;
  const message = error instanceof Error ? error.message : '';
  if (message.includes('Administration backend version is incompatible'))
    return 'Firebase authenticated this identity, but the Studio UI and API contract versions do not match. Release compatible versions together.';
  if (status === 0)
    return 'Firebase authenticated this identity, but no response came from /api/studio/session. Check the same-origin route, browser network/CORS errors, and proxy configuration.';
  if (status === 404)
    return 'Firebase authenticated this identity, but /api/studio/session is not routed to the Studio API.';
  if (status === 503)
    return `Firebase authenticated this identity, but the Studio API is unavailable (HTTP 503${message ? `: ${message}` : ''}). Check backend enablement, Render readiness, and API proxy configuration.`;
  if (status === 504)
    return 'Firebase authenticated this identity, but Render did not respond within the 60-second session window. It may still be waking up; wait briefly and retry. Your Firebase sign-in was successful.';
  if (status === 502)
    return 'Firebase authenticated this identity, but the Studio API proxy received an invalid upstream response. Check the Render service and Cloudflare proxy route.';
  if (status === 401 || status === 403)
    return `The Studio API denied this identity (HTTP ${status}). The account needs an active administrator membership and profile; sign-in alone does not grant access.`;
  if (typeof status === 'number')
    return `Firebase authenticated this identity, but the Studio API could not verify this session (HTTP ${status}).`;
  return 'Firebase authenticated this identity, but the Studio API could not verify this session. Check the API route and compatible release contract.';
}
