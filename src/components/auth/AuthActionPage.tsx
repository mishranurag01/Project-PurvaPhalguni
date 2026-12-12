import { useMemo, useState } from 'react';
import { applyActionCode } from 'firebase/auth';
import { auth } from '../../services/firebase';

type ViewState = 'ready' | 'working' | 'success' | 'error';

function safeContinueUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const target = new URL(value);
    if (target.protocol !== 'https:' || !['purvaphalguni.com', 'www.purvaphalguni.com'].includes(target.hostname)) return null;
    return target.href;
  } catch {
    return null;
  }
}

export default function AuthActionPage() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const mode = params.get('mode');
  const code = params.get('oobCode');
  const continueUrl = safeContinueUrl(params.get('continueUrl'));
  const [state, setState] = useState<ViewState>(() => mode === 'verifyEmail' && code ? 'ready' : 'error');
  const [message, setMessage] = useState(() => {
    if (!mode || !code) return 'This verification link is incomplete. Request a fresh email verification link and try again.';
    if (mode !== 'verifyEmail') return 'This link type is not supported on this page. Please return to PurvaPhalguni and request the appropriate email again.';
    return '';
  });

  const verify = async () => {
    if (!code || mode !== 'verifyEmail' || state === 'working' || state === 'success') return;
    setState('working');
    try {
      await applyActionCode(auth, code);
      if (auth.currentUser) {
        try {
          await auth.currentUser.reload();
          await auth.currentUser.getIdToken(true);
        } catch {
          // The action code has already been accepted by Firebase. A signed-out
          // visitor can simply sign in again to refresh their verified status.
        }
      }
      setMessage('Your email address has been verified successfully. You can now return to PurvaPhalguni and continue.');
      setState('success');
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      setMessage(
        code.includes('expired-action-code')
          ? 'This verification link has expired. Return to PurvaPhalguni and request a new verification email.'
          : code.includes('invalid-action-code')
            ? 'This verification link is invalid or has already been used. If your email is still unverified, request a new link.'
            : code.includes('user-disabled')
              ? 'This account is currently disabled. Please contact PurvaPhalguni support.'
              : 'We could not verify this email address. Check your connection and request a fresh verification link if the problem continues.',
      );
      setState('error');
    }
  };

  const goBack = () => {
    if (continueUrl) window.location.assign(continueUrl);
    else window.location.assign('https://purvaphalguni.com/');
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090d18] px-5 py-12 text-[#f4eadc]">
      <section className="w-full max-w-lg rounded-2xl border border-[#c9a47c]/35 bg-[#111827] p-7 shadow-2xl sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#c9a47c]">PurvaPhalguni · Account security</p>
        <h1 className="mt-5 font-serif text-3xl sm:text-4xl">Email verification</h1>
        <p className="mt-4 text-sm leading-7 text-[#d6d0c7]" role={state === 'error' ? 'alert' : 'status'} aria-live="polite">
          {state === 'ready' ? 'Confirm below to verify the email address associated with your PurvaPhalguni account.' :
            state === 'working' ? 'Verifying your email address securely…' : message}
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          {state === 'ready' && <button type="button" onClick={() => void verify()} className="min-h-12 rounded-lg bg-[#c9a47c] px-5 py-3 font-semibold text-[#20232b] hover:bg-[#d8b58f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f4eadc]">Verify email address</button>}
          {state === 'working' && <button type="button" disabled className="min-h-12 rounded-lg bg-[#c9a47c]/60 px-5 py-3 font-semibold text-[#20232b]">Verifying…</button>}
          {(state === 'success' || state === 'error') && <button type="button" onClick={goBack} className="min-h-12 rounded-lg bg-[#c9a47c] px-5 py-3 font-semibold text-[#20232b] hover:bg-[#d8b58f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f4eadc]">{state === 'success' ? 'Return to PurvaPhalguni' : 'Return to website'}</button>}
        </div>
        <p className="mt-8 text-xs leading-6 text-[#9ca3af]">For your security, opening this page does not consume the verification link. Verification happens only after you select the button.</p>
      </section>
    </main>
  );
}
