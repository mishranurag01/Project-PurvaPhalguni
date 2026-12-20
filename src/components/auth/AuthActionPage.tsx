import { useEffect, useMemo, useState } from 'react';
import {
  applyActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { auth } from '../../services/firebase';

type ViewState = 'ready' | 'working' | 'success' | 'error';
type ActionMode = 'verifyEmail' | 'verifyAndChangeEmail' | 'recoverEmail' | 'resetPassword';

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

function isActionMode(value: string | null): value is ActionMode {
  return value === 'verifyEmail'
    || value === 'verifyAndChangeEmail'
    || value === 'recoverEmail'
    || value === 'resetPassword';
}

function getErrorCode(error: unknown): string {
  return error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
}

export default function AuthActionPage() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const mode = params.get('mode');
  const code = params.get('oobCode');
  const continueUrl = safeContinueUrl(params.get('continueUrl'));
  const supportedMode = isActionMode(mode);
  const isReset = mode === 'resetPassword';
  const [state, setState] = useState<ViewState>(() => {
    if (!supportedMode || !code) return 'error';
    return isReset ? 'working' : 'ready';
  });
  const [message, setMessage] = useState(() => {
    if (!mode || !code) return 'This email action link is incomplete. Return to PurvaPhalguni and request a fresh email.';
    if (!supportedMode) return 'This email action is not supported. Return to PurvaPhalguni and request the appropriate email again.';
    if (isReset) return 'Checking your password reset link…';
    if (mode === 'verifyEmail') return 'Confirm below to verify the email address associated with your PurvaPhalguni account.';
    if (mode === 'verifyAndChangeEmail') return 'Confirm below to verify and update your account email address.';
    return 'Confirm below to restore the previous email address on your account.';
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (!isReset || !code) return;
    let active = true;
    void verifyPasswordResetCode(auth, code).then(() => {
      if (!active) return;
      setMessage('Choose a new password for your PurvaPhalguni account.');
      setState('ready');
    }).catch((error: unknown) => {
      if (!active) return;
      const errorCode = getErrorCode(error);
      setMessage(errorCode.includes('expired-action-code')
        ? 'This password reset link has expired. Return to PurvaPhalguni and request a new password reset email.'
        : 'This password reset link is invalid or has already been used. Request a fresh password reset email.');
      setState('error');
    });
    return () => { active = false; };
  }, [isReset, code]);

  const completeAction = async () => {
    if (!code || !supportedMode || state !== 'ready') return;

    if (isReset) {
      if (password.length < 8) {
        setMessage('Choose a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setMessage('The passwords do not match. Please check both fields.');
        return;
      }
    }

    setState('working');
    try {
      if (mode === 'resetPassword') {
        await confirmPasswordReset(auth, code, password);
        setMessage('Your password has been reset successfully. You can now sign in with your new password.');
      } else {
        await applyActionCode(auth, code);
        if (auth.currentUser) {
          try {
            await auth.currentUser.reload();
            await auth.currentUser.getIdToken(true);
          } catch {
            // The action code has already been accepted. A signed-out visitor can sign in again.
          }
        }
        if (mode === 'verifyEmail') {
          setMessage('Your email address has been verified successfully. You can now return to PurvaPhalguni and continue.');
        } else if (mode === 'verifyAndChangeEmail') {
          setMessage('Your new email address has been verified and updated successfully.');
        } else {
          setMessage('Your previous email address has been restored successfully. Please sign in again if needed.');
        }
      }
      setState('success');
    } catch (error) {
      const errorCode = getErrorCode(error);
      const expired = errorCode.includes('expired-action-code');
      const invalid = errorCode.includes('invalid-action-code');
      const weakPassword = errorCode.includes('weak-password');
      setMessage(
        weakPassword
          ? 'This password is too weak. Choose a stronger password and try again.'
          : expired
            ? 'This email action link has expired. Return to PurvaPhalguni and request a fresh email.'
            : invalid
              ? 'This email action link is invalid or has already been used. Request a fresh email if the action is still needed.'
              : errorCode.includes('user-disabled')
                ? 'This account is currently disabled. Please contact PurvaPhalguni support.'
                : 'We could not complete this account action. Check your connection and try again, or request a fresh email if the problem continues.',
      );
      setState(weakPassword && isReset ? 'ready' : 'error');
    }
  };

  const goBack = () => {
    if (continueUrl) window.location.assign(continueUrl);
    else window.location.assign(isReset ? 'https://purvaphalguni.com/login' : 'https://purvaphalguni.com/');
  };

  const heading = mode === 'resetPassword'
    ? 'Reset your password'
    : mode === 'verifyAndChangeEmail'
      ? 'Confirm your new email'
      : mode === 'recoverEmail'
        ? 'Restore your email address'
        : 'Email verification';

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090d18] px-5 py-12 text-[#f4eadc]">
      <section className="w-full max-w-lg rounded-2xl border border-[#c9a47c]/35 bg-[#111827] p-7 shadow-2xl sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#c9a47c]">PurvaPhalguni · Account security</p>
        <h1 className="mt-5 font-serif text-3xl sm:text-4xl">{heading}</h1>
        <p className="mt-4 text-sm leading-7 text-[#d6d0c7]" role={state === 'error' ? 'alert' : 'status'} aria-live="polite">
          {state === 'working' && !isReset ? 'Completing your account action securely…' : message}
        </p>
        {isReset && state === 'ready' && (
          <div className="mt-6 space-y-4">
            <label className="block text-sm font-medium text-[#e8ddcf]">
              New password
              <input type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} className="mt-2 min-h-12 w-full rounded-lg border border-[#c9a47c]/35 bg-[#090d18] px-4 text-base text-white outline-none focus:border-[#c9a47c]" />
            </label>
            <label className="block text-sm font-medium text-[#e8ddcf]">
              Confirm new password
              <input type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} className="mt-2 min-h-12 w-full rounded-lg border border-[#c9a47c]/35 bg-[#090d18] px-4 text-base text-white outline-none focus:border-[#c9a47c]" />
            </label>
          </div>
        )}
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          {state === 'ready' && (
            <button type="button" onClick={() => void completeAction()} className="min-h-12 rounded-lg bg-[#c9a47c] px-5 py-3 font-semibold text-[#20232b] hover:bg-[#d8b58f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f4eadc]">
              {isReset ? 'Save new password' : mode === 'verifyAndChangeEmail' ? 'Confirm email change' : mode === 'recoverEmail' ? 'Restore email address' : 'Verify email address'}
            </button>
          )}
          {state === 'working' && (
            <button type="button" disabled className="min-h-12 rounded-lg bg-[#c9a47c]/60 px-5 py-3 font-semibold text-[#20232b]">
              {isReset ? 'Checking link…' : 'Working…'}
            </button>
          )}
          {(state === 'success' || state === 'error') && (
            <button type="button" onClick={goBack} className="min-h-12 rounded-lg bg-[#c9a47c] px-5 py-3 font-semibold text-[#20232b] hover:bg-[#d8b58f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f4eadc]">
              {state === 'success' && isReset ? 'Go to sign in' : state === 'success' ? 'Return to PurvaPhalguni' : 'Return to website'}
            </button>
          )}
        </div>
        <p className="mt-8 text-xs leading-6 text-[#9ca3af]">For your security, opening this page does not consume the action link. The requested account change happens only after you confirm it here.</p>
      </section>
    </main>
  );
}
