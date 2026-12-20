import React, { useState } from 'react';
import { auth } from '../../services/firebase';
import { requestEmailVerification, requestPasswordReset } from '../../services/authEmailActions';
import { usePractice } from '../../context/PracticeContext';
import { soundSynth } from '../../utils/soundAmbience';
import { wakeRender } from '../../services/renderWake';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  User,
  Phone,
  Chrome
} from 'lucide-react';

interface UnifiedLoginPageProps {
  onCancel?: () => void;
}

export const UnifiedLoginPage: React.FC<UnifiedLoginPageProps> = ({
  onCancel
}) => {
  const { signIn, signInWithGoogle, registerClient, navigateTo } = usePractice();

  // Mode: 'login' or 'register'
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration form state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [regPhone, setRegPhone] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Status & feedback state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Handle Unified Sign In
  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessNotice(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password;

    if (!cleanEmail) {
      setErrorMessage('Please enter your registered email address.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (!cleanPassword.trim()) {
      setErrorMessage('Please enter your account password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const user = await signIn(cleanEmail, cleanPassword);
      soundSynth.playCelestialChime();
      setSuccessNotice('Authentication verified. Opening your destination...');
    } catch (err: any) {
      soundSynth.playSoftTap();
      const message = err?.message || 'Invalid email or password. Please verify your credentials.';
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    setErrorMessage(null);
    setSuccessNotice(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage('Enter your registered email address first.');
      return;
    }
    setIsSubmitting(true);
    try {
      await requestPasswordReset(cleanEmail);
      setSuccessNotice('If an account exists for that email address, a password reset email will be sent.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Password reset email could not be sent. Please try again later.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Client Self-Registration
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessNotice(null);

    const cleanName = regName.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanPassword = regPassword;

    if (!cleanName) {
      setErrorMessage('Please enter your full name.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (!cleanPassword.trim() || cleanPassword.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }

    if (regPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    if (!regPhone.trim()) {
      setErrorMessage('Please enter your contact number.');
      return;
    }

    if (!acceptedTerms) {
      setErrorMessage('Please review and accept the privacy and non-medical terms before registering.');
      return;
    }

    setIsSubmitting(true);
    try {
      const user = await registerClient({
        name: cleanName,
        email: cleanEmail,
        password: cleanPassword,
        phone: regPhone.trim() || undefined,
        consentAccepted: acceptedTerms
      });
      soundSynth.playCelestialChime();
      let notice = `Client sanctuary established for ${user.name}. Entering portal...`;
      if (auth.currentUser && !auth.currentUser.emailVerified) {
        try {
          await requestEmailVerification(auth.currentUser);
          notice = `Account created. A verification email has been sent to ${cleanEmail}. Please verify it before booking.`;
        } catch {
          notice = `Account created, but the verification email could not be sent right now. Please use the resend option from your booking page or contact support.`;
        }
      }
      setSuccessNotice(notice);
    } catch (err: any) {
      soundSynth.playSoftTap();
      setErrorMessage(err?.message || 'Could not complete registration. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setSuccessNotice(null);
    if (authMode === 'register' && !acceptedTerms) {
      setErrorMessage('Please accept the required privacy and consultation consent before continuing with Google.');
      return;
    }
    setIsSubmitting(true);
    try {
      const user = await signInWithGoogle(authMode === 'register' ? acceptedTerms : true);
      soundSynth.playCelestialChime();
      setSuccessNotice(`Welcome, ${user.name}. Authentication verified.`);
    } catch (err: any) {
      soundSynth.playSoftTap();
      setErrorMessage(err?.message || 'Google sign-in could not be completed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="relative z-10 w-full bg-[#F9F6F0] text-[#352619] lg:min-h-screen">
      <section className="relative grid w-full grid-cols-1 overflow-hidden lg:min-h-screen bg-[#F9F6F0] lg:grid-cols-2">
        <header className="absolute left-5 top-4 z-30 flex items-center gap-3 sm:left-9 sm:top-8">
          {onCancel && <button type="button" onClick={onCancel} aria-label="Back to website" className="flex h-9 w-9 items-center justify-center rounded-full sm:h-11 sm:w-11 border border-[#8B6847] bg-[#F9F6F0]/95 text-[#352619]"><ArrowLeft className="h-5 w-5" /></button>}
          <span className="font-serif text-base font-semibold tracking-[0.14em] sm:text-lg">PURVAPHALGUNI</span>
        </header>

        {/* Welcome and social identity — left on desktop, first on mobile. */}
        <div className="relative flex flex-col justify-start self-start overflow-hidden bg-[#D9A87B] px-5 pb-8 pt-[5.5rem] sm:px-10 lg:min-h-screen lg:justify-center lg:px-10 xl:px-14 lg:pb-12 lg:pt-24">
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-44 -right-40 h-[420px] w-[420px] rounded-full bg-[#F9F6F0]/15 lg:-bottom-64 lg:-right-52 lg:h-[650px] lg:w-[650px]" />
          <div aria-hidden="true" className="pointer-events-none absolute -left-44 top-1/2 hidden h-[500px] w-[500px] rounded-full border-[75px] border-[#F9F6F0]/15 lg:block" />
          <div className="relative z-10 w-full max-w-md text-center lg:ml-0 lg:mr-auto lg:text-left">
            <h1 className="font-serif text-4xl font-medium lg:text-7xl xl:text-8xl"><span className="lg:hidden">Welcome Back!</span><span className="hidden lg:inline">Welcome!</span></h1>
            <p className="mt-1 text-sm text-[#503922] lg:mt-3">Your journey begins here.</p>
            <div className="mt-3 space-y-2 lg:mt-6 lg:space-y-3">
              <button type="button" onClick={handleGoogleSignIn} disabled={isSubmitting || (authMode === 'register' && !acceptedTerms)} className="flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-[#FFFCF7] px-4 text-sm font-semibold text-[#352619] transition-colors hover:bg-white disabled:opacity-50"><Chrome className="h-5 w-5" />Continue with Google</button>
              <button type="button" disabled aria-disabled="true" className="flex min-h-12 w-full items-center justify-center gap-3 rounded-full border border-[#8C7258] bg-[#E9D5BA] px-4 text-sm font-medium text-[#66523F] opacity-80"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0 fill-current"><path d="M17.05 12.54c.03 3.08 2.7 4.1 2.73 4.11-.02.07-.43 1.49-1.41 2.95-.85 1.26-1.73 2.52-3.12 2.55-1.36.03-1.8-.82-3.36-.82-1.56 0-2.05.79-3.34.85-1.34.05-2.36-1.36-3.22-2.62-1.76-2.54-3.11-7.19-1.3-10.32a4.99 4.99 0 0 1 4.22-2.58c1.32-.03 2.57.9 3.37.9.8 0 2.3-1.11 3.88-.95.66.03 2.52.27 3.71 2.02-.1.06-2.21 1.29-2.19 3.91ZM14.5 4.95A4.89 4.89 0 0 0 15.62 1a4.98 4.98 0 0 0-3.25 1.87 4.69 4.69 0 0 0-1.16 3.83c1.23.1 2.5-.63 3.29-1.75Z"/></svg>Continue with Apple</button>
            </div>
            {authMode === 'register' && <label className="mt-5 flex items-start gap-2 text-xs leading-relaxed"><input type="checkbox" checked={acceptedTerms} onChange={e => setAcceptedTerms(e.target.checked)} disabled={isSubmitting} className="mt-1 accent-[#62411F]" /><span>I agree to the required privacy, terms, and consultation consent.</span></label>}
          </div>
        </div>

        {/* Email and password — right on desktop, immediately after social login on mobile. */}
        <div className="relative flex flex-col justify-start bg-[#F9F6F0] px-5 pb-4 pt-[18px] lg:justify-center sm:px-10 lg:min-h-screen lg:px-12 lg:pt-24">
          <div className="w-full max-w-md lg:ml-0 lg:mr-auto">
            <div className="mb-7 hidden lg:block">
              <h2 className="font-serif text-4xl font-medium">{authMode === 'login' ? 'Welcome Back!' : 'Create an Account'}</h2>
              <p className="mt-2 text-sm text-[#6D5942]">{authMode === 'login' ? 'Enter your credentials to continue.' : 'Complete your registration details.'}</p>
            </div>
            {errorMessage && <div role="alert" className="mb-4 rounded-xl border border-red-800/30 bg-red-50 p-3 text-sm text-red-900">{errorMessage}</div>}
            {successNotice && <div role="status" className="mb-4 rounded-xl bg-green-50 p-3 text-sm text-green-900">{successNotice}</div>}
            <div className="[&_input]:min-h-12 [&_input]:text-base [&_label]:text-[#47331F] [&_button[type=submit]]:min-h-12">
{authMode === 'login' ? (
            <form onSubmit={handleSignInSubmit} className="space-y-4" noValidate>
              {/* Email Input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#51402D]"
                >
                  Registered Email Address
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#86745E]">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    disabled={isSubmitting}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder=""
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#C8B69E] bg-white text-xs text-[#251C14] placeholder:text-[#86745E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D9A87B] focus:border-[#D9A87B] transition-all disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Password Input with Show/Hide Control */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#51402D]"
                  >
                    Account Password
                  </label>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#86745E]">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    disabled={isSubmitting}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder=""
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-[#C8B69E] bg-white text-xs text-[#251C14] placeholder:text-[#86745E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C59B4B] focus:border-[#C59B4B] transition-all disabled:opacity-50 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    disabled={isSubmitting}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#86745E] hover:text-[#251C14] focus:outline-none transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex justify-end">
                <button type="button" onClick={handlePasswordReset} disabled={isSubmitting} className="text-xs font-semibold text-[#805627] underline underline-offset-4 disabled:opacity-50">Forgot password?</button>
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 px-4 rounded-xl bg-[#D9A87B] hover:bg-[#E7BA90] hover:-translate-y-0.5 active:translate-y-0 text-[#15110E] text-xs font-semibold tracking-wider uppercase flex items-center justify-center gap-2 shadow-sm transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#C59B4B] focus:ring-offset-2"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Verifying Credentials...</span>
                    </>
                  ) : (
                    <>
                      <span>Sign In</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#2A2116]" />
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            /* 2. CLIENT REGISTRATION FORM */
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5" noValidate>
              <div className="space-y-1">
                <label
                  htmlFor="reg-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#51402D]"
                >
                  Full Name
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#86745E]">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    id="reg-name"
                    name="name"
                    type="text"
                    required
                    disabled={isSubmitting}
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder=""
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#C8B69E] bg-white text-xs text-[#251C14] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C59B4B] transition-all disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="reg-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#51402D]"
                >
                  Email Address
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#86745E]">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    required
                    disabled={isSubmitting}
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder=""
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#C8B69E] bg-white text-xs text-[#251C14] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C59B4B] transition-all disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#51402D]"
                >
                  Create Secure Password (8+ chars)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#86745E]">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    id="reg-password"
                    name="password"
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    disabled={isSubmitting}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder=""
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-[#C8B69E] bg-white text-xs text-[#251C14] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C59B4B] transition-all disabled:opacity-50 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword(!showRegPassword)}
                    disabled={isSubmitting}
                    aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#86745E] hover:text-[#251C14] focus:outline-none transition-colors"
                  >
                    {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>


              <div className="space-y-1">
                <label htmlFor="reg-confirm-password" className="block text-xs font-semibold uppercase tracking-wider text-[#51402D]">Confirm Password</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#86745E]"><Lock className="w-4 h-4" /></div>
                  <input id="reg-confirm-password" name="confirmPassword" type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" required disabled={isSubmitting} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="" className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-[#C8B69E] bg-white text-xs text-[#251C14] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C59B4B] transition-all disabled:opacity-50 font-mono" />
                  <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} disabled={isSubmitting} aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'} className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#86745E] hover:text-[#251C14]"><>{showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</></button>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="reg-phone"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#51402D]"
                >
                  Contact Number
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#86745E]">
                    <Phone className="w-4 h-4" />
                  </div>
                  <input
                    id="reg-phone"
                    name="phone"
                    type="tel"
                    required
                    disabled={isSubmitting}
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder=""
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#C8B69E] bg-white text-xs text-[#251C14] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C59B4B] transition-all disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || !regName.trim() || !regEmail.trim() || regPassword.length < 8 || regPassword !== confirmPassword || !regPhone.trim() || !acceptedTerms}
                  className="w-full py-3 px-4 rounded-xl bg-[#B78A54] hover:bg-[#D9A87B] text-[#20160D] text-xs font-semibold tracking-wider uppercase flex items-center justify-center gap-2 shadow-sm transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#C59B4B]"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Establishing Account...</span>
                    </>
                  ) : (
                    <>
                      <span>Complete Registration</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#C59B4B]" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
            </div>
            <div className="mt-4 text-center text-sm">
              {authMode === 'login' ? "Don't have an account?" : 'Already have an account?'}{' '}
              <button type="button" className="font-semibold text-[#805627] underline underline-offset-4" onClick={() => { if (authMode === 'login') {
                void wakeRender();
                setAuthMode('register');
              } else {
                setAuthMode('login');
              } setErrorMessage(null); setSuccessNotice(null); }}>{authMode === 'login' ? 'Sign Up' : 'Sign In'}</button>
            </div>
            <button type="button" onClick={() => navigateTo('/policy')} className="mt-2 block w-full text-center text-sm text-[#725B40] underline underline-offset-2">Privacy Policy</button>
          </div>
        </div>
      </section>
    </main>
  );
};
