import { wakeRender } from '../../services/renderWake';
import React, { useState } from 'react';
import { usePractice } from '../../context/PracticeContext';
import { isDemoModeEnabled, getDemoCredentials, isProductionEnvironment } from '../../utils/cryptoAuth';
import { soundSynth } from '../../utils/soundAmbience';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  User,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Phone,
  Chrome,
  Apple
} from 'lucide-react';
import { CelestialCompanion } from './CelestialCompanion';

interface UnifiedLoginPageProps {
  onCancel?: () => void;
}

export const UnifiedLoginPage: React.FC<UnifiedLoginPageProps> = ({
  onCancel
}) => {
  const { signIn, signInWithGoogle, registerClient, navigateTo } = usePractice();
  const isDemo = isDemoModeEnabled();
  const isProd = isProductionEnvironment();

  // Mode: 'login' or 'register'
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);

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

  // Demo helper state (only visible in dev demo mode)
  const [showDemoHelper, setShowDemoHelper] = useState(false);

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
      setSuccessNotice(`Client sanctuary established for ${user.name}. Entering portal...`);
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

  // Quick fill for development demo credentials
  const fillCredential = (targetEmail: string, targetPass: string) => {
    if (!isDemo) return;
    soundSynth.playSoftTap();
    setEmail(targetEmail);
    setPassword(targetPass);
    setErrorMessage(null);
  };

  return (
    <main className="relative z-10 mx-auto flex min-h-[calc(100vh-2rem)] w-full max-w-6xl items-center justify-center px-3 py-8 sm:px-6">
      <section className="grid w-full overflow-hidden rounded-[2rem] border border-[#D9A87B]/35 bg-[#F9F6F0] shadow-[0_30px_100px_rgba(0,0,0,0.45)] lg:min-h-[610px] lg:grid-cols-2">
        {/* Gold welcome and credentials panel — inspired by the supplied split-screen reference. */}
        <div className="relative order-2 flex flex-col justify-center overflow-hidden bg-gradient-to-br from-[#D9A87B] via-[#C69A64] to-[#9B713F] px-6 py-9 text-[#281C10] sm:px-12 lg:order-1 lg:py-12">
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-36 h-80 w-80 rounded-full border-[50px] border-[#F9F6F0]/20" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-40 h-96 w-96 rounded-full border border-[#F9F6F0]/30" />
          <div className="relative z-10 mx-auto w-full max-w-md">
            <div className="mb-7 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#352518]/45 text-2xl" aria-hidden="true">✦</div>
              <p className="font-serif text-xl tracking-[0.15em]">PURVAPHALGUNI</p>
              <h2 className="mt-4 font-serif text-3xl sm:text-4xl">{authMode === 'login' ? 'Welcome Back!' : 'Begin Your Journey'}</h2>
              <p className="mt-2 text-sm text-[#49331E]">{authMode === 'login' ? 'Enter your credentials to continue.' : 'Create your account to begin.'}</p>
            </div>
            {errorMessage && <div role="alert" className="mb-4 rounded-xl border border-red-800/30 bg-white/90 p-3 text-sm text-red-900">{errorMessage}</div>}
            {successNotice && <div role="status" className="mb-4 rounded-xl bg-white/80 p-3 text-sm text-[#2B402C]">{successNotice}</div>}
            <div className="[&_input]:min-h-11 [&_label]:text-[#3B2A19] [&_input]:text-sm [&_button]:min-h-10">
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
                    onFocus={() => setPasswordFocused(true)}
                    onBlur={() => setPasswordFocused(false)}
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

              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || !email.trim() || !password.trim()}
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
          </div>
        </div>

        {/* Cream social-auth panel with a broad sweeping gold corner. */}
        <div className="relative order-1 flex min-h-[320px] flex-col justify-center overflow-hidden bg-[#F9F6F0] px-6 py-10 text-[#2B2117] sm:px-12 lg:order-2 lg:py-12">
          <div aria-hidden="true" className="pointer-events-none absolute -right-36 -top-52 h-[440px] w-[440px] rounded-full bg-[#D9A87B] sm:-right-44 sm:-top-56 sm:h-[520px] sm:w-[520px]" />
          {onCancel && <button type="button" onClick={onCancel} aria-label="Return to homepage" className="absolute left-5 top-5 z-20 rounded-full border border-[#9E825E] bg-[#F9F6F0]/90 p-2 text-[#3B2A19]"><ArrowLeft className="h-5 w-5" /></button>}
          <div className="relative z-10 mx-auto w-full max-w-sm text-center">
            <p className="mb-2 font-serif text-4xl font-semibold text-[#3C2B1A]">{authMode === 'login' ? 'welcome' : 'join us'}</p>
            <p className="mb-8 text-sm text-[#6B5A45]">{authMode === 'login' ? 'Sign in to your account to continue' : 'Sign up and begin your journey'}</p>
            <div className="space-y-3">
              <button type="button" onClick={handleGoogleSignIn} disabled={isSubmitting || (authMode === 'register' && !acceptedTerms)}
                className="flex min-h-12 w-full items-center justify-center gap-3 rounded-full border border-[#B9A487] bg-white px-5 text-sm font-semibold text-[#38291A] transition-colors hover:bg-[#F0E7D9] disabled:cursor-not-allowed disabled:opacity-50">
                <Chrome className="h-5 w-5" /> Continue with Google
              </button>
              <button type="button" disabled aria-disabled="true" className="flex min-h-12 w-full items-center justify-center gap-3 rounded-full border border-[#D0C3B0] bg-[#EEE9E0] px-5 text-sm text-[#736858] opacity-75">
                <Apple className="h-5 w-5" /> Continue with Apple (Coming soon)
              </button>
            </div>
            {authMode === 'register' && (
              <label className="mt-5 flex items-start gap-2 text-left text-xs leading-relaxed text-[#594735]">
                <input type="checkbox" checked={acceptedTerms} onChange={e => setAcceptedTerms(e.target.checked)} disabled={isSubmitting} className="mt-1 accent-[#9B713F]" />
                <span>I agree to the required privacy, terms, and consultation consent.</span>
              </label>
            )}
            <div className="mt-7 text-sm">
              {authMode === 'login' ? "Don't have an account?" : 'Already have an account?'}{' '}
              <button type="button" className="font-semibold text-[#805627] underline underline-offset-4" onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setErrorMessage(null); setSuccessNotice(null); }}>
                {authMode === 'login' ? 'Sign Up' : 'Sign In'}
              </button>
            </div>
            <button type="button" onClick={() => navigateTo('/policy')} className="mt-5 text-xs text-[#725B40] underline underline-offset-2">Policy information</button>
          </div>
        </div>
      </section>
    </main>
  );
};
