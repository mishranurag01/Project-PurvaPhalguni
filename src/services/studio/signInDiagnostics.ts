function firebaseCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^auth\/[a-z-]+$/.test(code) ? code : undefined;
}

/** Present actionable, non-secret Firebase failures without hiding the auth stage. */
export function firebaseSignInFailure(error: unknown): string {
  const code = firebaseCode(error);
  const suffix = code ? ` (Firebase code: ${code})` : '';
  const details: Record<string, string> = {
    'auth/invalid-credential': 'Firebase rejected the supplied sign-in credentials. Firebase intentionally does not reveal whether the email or password was incorrect. Recheck both fields; if they are correct, use Forgot password to verify/reset the account password.',
    'auth/user-not-found': 'No Firebase account was found for this email address. Check the email address or create the account first.',
    'auth/wrong-password': 'Firebase rejected the password for this account. Check the password or use Forgot password.',
    'auth/invalid-email': 'The email address format was rejected by Firebase. Check the address for spelling errors.',
    'auth/network-request-failed': 'The browser could not reach Firebase Authentication. Check your internet connection, DNS, content blockers, and Firebase auth domain.',
    'auth/timeout': 'Firebase Authentication timed out. Check your connection and try again.',
    'auth/too-many-requests': 'Firebase temporarily blocked sign-in attempts because there were too many requests. Wait before trying again.',
    'auth/user-disabled': 'Firebase has disabled this account. Contact the project administrator.',
    'auth/operation-not-allowed': 'Email/password sign-in is disabled in this Firebase project. The administrator must enable the Email/Password provider.',
    'auth/invalid-api-key': 'Firebase rejected the API key used by this Studio release. This is a deployment configuration problem; contact the project administrator.',
    'auth/api-key-not-valid': 'Firebase rejected the API key used by this Studio release. This is a deployment configuration problem; contact the project administrator.',
    'auth/unauthorized-domain': 'Firebase does not authorize this website domain for sign-in. The administrator must add this exact hostname to Firebase Authentication authorized domains.',
    'auth/app-not-authorized': 'This app is not authorized to use the configured Firebase project. The administrator must check the Firebase app registration and API restrictions.',
    'auth/invalid-app-credential': 'Firebase rejected the app verification credential. Refresh the page and retry; if it persists, the administrator must check app verification configuration.',
    'auth/internal-error': 'Firebase returned an internal authentication error. Retry shortly; if it persists, check Firebase Authentication service status and project configuration.',
    'auth/account-exists-with-different-credential': 'An account already exists with this email using a different sign-in method. Use the original sign-in method.',
  };
  if (code && details[code]) return details[code] + suffix;
  if (code) return `Firebase sign-in failed with an unclassified authentication error. Share this code with the administrator: ${code}.`;
  const message = error instanceof Error ? error.message.trim() : '';
  return message
    ? `Sign-in could not be completed: ${message}`
    : 'Sign-in could not be completed because the browser returned no Firebase error code. Check the browser connection and try again.';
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
