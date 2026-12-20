type TokenUser = { getIdToken(forceRefresh?: boolean): Promise<string> };

async function postAuthAction(path: string, body: Record<string, unknown>, token?: string): Promise<void> {
  const response = await fetch('/api/auth-actions/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body), credentials: 'same-origin', cache: 'no-store',
  });
  const payload = await response.json().catch(() => null) as { success?: boolean; message?: string; error?: { message?: string } } | null;
  if (!response.ok || payload?.success !== true) {
    throw new Error(payload?.error?.message || 'Account email could not be sent. Please try again later.');
  }
}
export async function requestEmailVerification(user: TokenUser): Promise<void> {
  await postAuthAction('verification', {}, await user.getIdToken());
}
export async function requestPasswordReset(email: string): Promise<void> {
  await postAuthAction('password-reset', { email: email.trim().toLowerCase() });
}
