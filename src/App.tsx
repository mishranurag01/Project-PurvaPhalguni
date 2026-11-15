import { bookingReferenceQuery } from "./shared/bookingPayment";
import { wakeRender } from './services/renderWake';
import { stripAppBase } from './shared/appNavigation';
import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { PracticeProvider, usePractice } from './context/PracticeContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { DevRolePreview } from './components/common/DevRolePreview';
const UnifiedLoginPage = lazy(() => import('./components/auth/UnifiedLoginPage').then(module => ({ default: module.UnifiedLoginPage })));
import { PublicHeader } from './components/public/PublicHeader';
import { HeroSection } from './components/public/HeroSection';
import { ObservatorySystemSection } from './components/public/ObservatorySystemSection';
const DoshaKnowledgePage = lazy(() => import('./components/public/DoshaKnowledgePage').then(module => ({ default: module.DoshaKnowledgePage })));
import { AboutSection } from './components/public/AboutSection';
import { HowItWorksSection } from './components/public/HowItWorksSection';
import { ReviewsSection } from './components/public/ReviewsSection';
import { FaqSection } from './components/public/FaqSection';
import { PublicFooter } from './components/public/PublicFooter';
const RamShalakaPage = lazy(() => import('./components/public/RamShalakaPage').then(module => ({ default: module.RamShalakaPage })));
const ServicesPage = lazy(() => import('./components/public/ServicesPage').then(module => ({ default: module.ServicesPage })));
const SixfoldJourney = lazy(() => import('./components/public/SixfoldJourney').then(module => ({ default: module.SixfoldJourney })));
const AboutPage = lazy(() => import('./features/about/AboutPage'));
const FeedbackPage = lazy(() => import('./features/feedback/FeedbackPage'));
const NotFoundPage = lazy(() => import('./components/public/NotFoundPage'));
import CosmicErrorPage from './components/public/CosmicErrorPage';
const BookingWizard = lazy(() => import('./components/public/BookingWizard').then(module => ({ default: module.BookingWizard })));
const ClientPortal = lazy(() => import('./components/client/ClientPortal').then(module => ({ default: module.ClientPortal })));
const AffiliatePortal = lazy(() => import('./components/affiliate/AffiliatePortal').then(module => ({ default: module.AffiliatePortal })));
const AdminPortal = lazy(() => import('./components/admin/WebsiteAdmin').then(module => ({ default: module.WebsiteAdmin })));
import { CosmicNotFound } from './components/common/CosmicNotFound';
import { NotAuthenticated } from './components/common/NotAuthenticated';
import { PermissionDenied } from './components/common/PermissionDenied';
import { CelestialBackdrop } from './components/CelestialOrb';
import { IntroSequence } from './components/intro/IntroSequence';
import { CookieConsentManager } from './components/common/CookieConsentManager';
import { ServicePlan } from './types/practice';
import { ShieldCheck } from 'lucide-react';

function MainSanctuaryLayout() {
  const [showIntro, setShowIntro] = useState(() => {
    try { return sessionStorage.getItem('purvaphalguni:intro-seen') !== '1'; }
    catch { return true; }
  });
  const [loadSixfold, setLoadSixfold] = useState(false);
  const [isOffline, setIsOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  useEffect(() => {
    const syncConnectivity = () => setIsOffline(!navigator.onLine);
    window.addEventListener('online', syncConnectivity);
    window.addEventListener('offline', syncConnectivity);
    return () => { window.removeEventListener('online', syncConnectivity); window.removeEventListener('offline', syncConnectivity); };
  }, []);
  const returnTab = useRef<'home' | 'services' | 'about' | 'booking'>('home');

  const {
    currentRole,
    currentUser,
    currentRoute,
    publicTab,
    settings,
    services,
    users,
    reviews,
    preselectedService,
    reducedMotion,
    navigateTo,
    setRole,
    signOut,
    setPublicTab,
    selectServiceForBooking,
    updateSettings
  } = usePractice();

  // Public sections share the same route. Reset the retained homepage scroll position
  // when entering a different full-page view (especially booking from Sixfold Journey).
  useLayoutEffect(() => {
    if (currentRoute === '/' && (publicTab === 'booking' || publicTab === 'services')) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [currentRoute, publicTab]);

  const paymentLinkHandled = useRef(false);
  useEffect(() => {
    if(!paymentLinkHandled.current && currentRoute==='/' && bookingReferenceQuery(window.location.search)) {
      paymentLinkHandled.current=true;setShowIntro(false);setPublicTab('booking');
    }
  },[currentRoute,setPublicTab]);

  const completeIntro = useCallback(() => setShowIntro(false), []);
  useEffect(() => {
    if (showIntro && currentRoute === '/') {
      // Mark on display so refresh or navigation during the sequence cannot replay it.
      try { sessionStorage.setItem('purvaphalguni:intro-seen', '1'); } catch { /* Storage may be disabled. */ }
    } else if (currentRoute !== '/') {
      setShowIntro(false);
    }
  }, [showIntro, currentRoute]);

  // Allow the initial homepage render and Observatory work to start first.
  // Begin fetching Sixfold Journey after a short delay, regardless of scroll position.
  useEffect(() => {
    if (currentRoute !== '/' || publicTab !== 'home') return;
    const timer = window.setTimeout(() => setLoadSixfold(true), 1500);
    return () => window.clearTimeout(timer);
  }, [currentRoute, publicTab]);

  // If authenticated user visits /login, redirect automatically to their portal
  useEffect(() => {
    if (currentRoute === '/login' && currentUser && currentRole !== 'public') {
      if (currentRole === 'client') navigateTo('/client');
      else if (currentRole === 'affiliate') navigateTo('/affiliate');
      else if (currentRole === 'admin') navigateTo('/admin');
    }
  }, [currentRoute, currentUser, currentRole, navigateTo]);

  const openSignIn = () => {
    void wakeRender();
    if (currentRoute === '/') returnTab.current = publicTab;
    navigateTo('/login');
  };

  const returnFromSignIn = () => {
    navigateTo('/');
    setPublicTab(returnTab.current);
  };

  const handleBookService = (service: ServicePlan) => {
    selectServiceForBooking(service);
  };

  // Visual previews only; never expose simulated failures on production routes.
  const preview = import.meta.env.DEV ? stripAppBase(window.location.pathname, import.meta.env.BASE_URL).match(/^\/__preview\/(500|503|offline)\/?$/)?.[1] : undefined;
  if (preview === '500' || preview === '503' || preview === 'offline') {
    return <Suspense fallback={<div className="min-h-screen bg-[#03050c]" />}><CosmicErrorPage kind={preview} /></Suspense>;
  }

  if (isOffline) {
    return <Suspense fallback={<div className="min-h-screen bg-[#03050c]" />}><CosmicErrorPage kind="offline" onRetry={() => { if (navigator.onLine) { setIsOffline(false); } else { window.alert('Still offline. Please reconnect and try again.'); } }} /></Suspense>;
  }

  if (currentRoute === '/404') {
    return <Suspense fallback={<div className="min-h-screen bg-[#03050c]" aria-busy="true" />}><NotFoundPage /></Suspense>;
  }

  if (currentRoute === '/feedback') {
    return <Suspense fallback={<div className="min-h-screen bg-[#070a12]" aria-busy="true" />}><FeedbackPage /></Suspense>;
  }

  // Keep the cinematic route outside all shared site chrome and effects.
  if (currentRoute === '/about') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#050711]" aria-busy="true" />}>
        <AboutPage />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#0F172A] relative selection:bg-[#EBDAB5] selection:text-[#0F172A]">
      {/* Subtle Celestial Geometry Backdrop */}
      <CelestialBackdrop reducedMotion={reducedMotion} />

      {currentRoute === '/404' && <CosmicNotFound onReturnHome={() => { navigateTo('/'); setPublicTab('home'); }} />}

      {/* 1. UNIFIED LOGIN ROUTE (/login) — distraction-free authentication */}
      {currentRoute === '/login' && (
        <main className="relative z-10 flex min-h-screen items-center justify-center p-4">
          <Suspense fallback={<div role="status" className="min-h-[180px] flex items-center justify-center text-sm text-[#64748B]">Loading section…</div>}>
              <UnifiedLoginPage
            onSuccessRedirect={(role) => {
              if (role === 'admin') navigateTo('/admin');
              else if (role === 'affiliate') navigateTo('/affiliate');
              else navigateTo('/client');
            }}
            onCancel={returnFromSignIn}
          />
              </Suspense>
        </main>
      )}

      {/* Policy placeholder: no draft legal text is published yet. */}
      {currentRoute === '/policy' && (
        <div className="relative z-10 flex min-h-screen flex-col">
          <PublicHeader settings={settings} activeTab={publicTab} onNavigate={setPublicTab} onOpenSignIn={openSignIn} onReplayIntro={() => { navigateTo('/'); setShowIntro(true); }} reducedMotion={reducedMotion} />
          <main className="flex-1 flex items-center justify-center px-4 py-16">
            <section className="max-w-xl w-full rounded-3xl border border-[#E8E2D8] bg-white/90 p-8 sm:p-10 text-center shadow-xl shadow-slate-900/5">
              <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#C59B4B]/40 bg-[#FAF3E3]"><ShieldCheck className="h-6 w-6 text-[#C59B4B]" /></div>
              <h1 className="font-serif text-2xl text-[#0F172A]">Policy Information</h1>
              <p className="mt-3 text-sm leading-relaxed text-[#64748B]">Our privacy policy and terms are being prepared. The finalized policy will be published here before this page is used to present the complete policy.</p>
              <button type="button" onClick={() => navigateTo('/login')} className="mt-6 rounded-xl bg-[#0F172A] px-5 py-3 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#1E293B]">Return to Sign In</button>
            </section>
          </main>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={setPublicTab} />
        </div>
      )}

      {/* Free devotional experience: independent of paid services. */}
      {currentRoute === '/ram-shalaka' && (
        <div className="relative z-10 min-h-screen flex flex-col">
          <PublicHeader settings={settings} activeTab="home" onNavigate={setPublicTab} onOpenSignIn={openSignIn} reducedMotion={reducedMotion} />
          <div className="flex-1"><Suspense fallback={<div role="status" className="py-24 text-center text-sm text-[#64748B]">Loading Shri Ram Shalaka…</div>}><RamShalakaPage onBack={() => { navigateTo('/'); setPublicTab('home'); }} /></Suspense></div>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={setPublicTab} />
        </div>
      )}

      {/* Public classical constitution study routes */}
      {(['kapha','pitta','vata'] as const).map(dosha => currentRoute === `/ayurveda/${dosha}` && (
        <div key={dosha} className="relative z-10 min-h-screen">
          <PublicHeader settings={settings} activeTab="home" onNavigate={setPublicTab} onOpenSignIn={openSignIn} onReplayIntro={() => { navigateTo('/'); setShowIntro(true); }} reducedMotion={reducedMotion} />
          <main><Suspense fallback={<div role="status" className="py-24 text-center text-sm text-[#64748B]">Loading Ayurveda knowledge…</div>}><DoshaKnowledgePage dosha={dosha} onBack={() => { navigateTo('/'); setPublicTab('home'); }} onSelect={(next) => navigateTo(`/ayurveda/${next}`)} /></Suspense></main>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={setPublicTab} />
        </div>
      ))}

      {/* 2. PUBLIC WEBSITE EXPERIENCE (/) */}
      {currentRoute === '/' && (
        <div className={`relative z-10 flex flex-col min-h-screen ${publicTab === 'booking' ? 'booking-shell' : ''}`}>
          <PublicHeader
            settings={settings}
            activeTab={publicTab}
            onNavigate={(tab) => setPublicTab(tab)}
            onOpenSignIn={openSignIn}
            onReplayIntro={() => setShowIntro(true)}
            reducedMotion={reducedMotion}
          />

          <main className="flex-1 animate-fade-in-up" key={publicTab}>
            {/* PUBLIC HOME PAGE SCROLL SEQUENCE */}
            {publicTab === 'home' && (
              <>
                {/* 1. Hero Section */}
                <HeroSection
                  settings={settings}
                  onBookClick={() => document.getElementById('medical-astrology')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })}
                  onExploreServices={() => document.getElementById('sixfold-journey')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })}
                  reducedMotion={reducedMotion}
                />

                {/* 2. Medical Astrology, Observatory, Ram Shalaka, and Cartomancy */}
                <ObservatorySystemSection
                  onOpenDosha={(dosha) => navigateTo(`/ayurveda/${dosha}`)}
                  onOpenRamShalaka={() => { navigateTo('/ram-shalaka'); window.scrollTo(0, 0); }}
                  reducedMotion={reducedMotion}
                />

                {/* 3. Animated six-service portrait gallery on the homepage */}
                <div id="sixfold-journey" className="scroll-mt-24 mx-auto w-full max-w-[1600px] px-3 py-12 sm:px-6 lg:px-10">
                  {loadSixfold ? (
                    <Suspense fallback={<div aria-hidden="true" className="min-h-[440px] rounded-[2rem] bg-[#f8f5ee]" />}>
                      <SixfoldJourney services={services} onBookService={handleBookService} reducedMotion={reducedMotion} />
                    </Suspense>
                  ) : (
                    <div aria-hidden="true" className="min-h-[440px] rounded-[2rem] bg-[#f8f5ee]" />
                  )}
                </div>

                {/* 4. How It Works */}
                <HowItWorksSection />

                {/* 5. Client Reviews */}
                <ReviewsSection reviews={reviews} />

                {/* 6. FAQ */}
                <FaqSection />
              </>
            )}

            {/* SERVICES PAGE */}
            {publicTab === 'services' && (
              <Suspense fallback={<div role="status" className="min-h-[180px] flex items-center justify-center text-sm text-[#64748B]">Loading section…</div>}>
              <ServicesPage
                services={services}
                settings={settings}
                onBookService={handleBookService}
                reducedMotion={reducedMotion}
                showJourney={false}
              />
              </Suspense>
            )}



            {/* BOOKING PAGE / WIZARD */}
            {publicTab === 'booking' && (
              <Suspense fallback={<div role="status" className="min-h-[180px] flex items-center justify-center text-sm text-[#64748B]">Loading section…</div>}>
              <BookingWizard
                services={services}
                practitioners={users.filter((u) => u.role === 'affiliate')}
                settings={settings}
                preselectedService={preselectedService}
                onSignIn={() => navigateTo('/login')}
                onBookingCompleted={() => {
                  // Handled via PracticeStore listener
                }}
                onCancel={() => setPublicTab('home')}
                reducedMotion={reducedMotion}
              />
              </Suspense>
            )}
          </main>

          {/* Footer */}
          <PublicFooter
            settings={settings}
            onOpenSignIn={openSignIn}
            onNavigate={(tab) => setPublicTab(tab)}
          />
        </div>
      )}

      {/* 3. CLIENT PORTAL DESTINATION ROUTE (/client) — Identity-based authorization */}
      {currentRoute === '/client' && (
        <div className="relative z-10">
          {currentUser && currentUser.role === 'client' ? (
            currentUser.activeStatus === 'deactivated' || currentUser.activeStatus === 'suspended' ? (
              <PermissionDenied
                requiredRoleName="Active Clients"
                customMessage="Your client account is currently suspended or deactivated. Please contact the sanctuary administration."
                onReturnHome={() => signOut()}
                onSwitchAccount={() => navigateTo('/login')}
              />
            ) : (
              <Suspense fallback={<div role="status" className="min-h-[180px] flex items-center justify-center text-sm text-[#64748B]">Loading section…</div>}>
              <ClientPortal
                client={currentUser}
                settings={settings}
                onExitPortal={() => signOut()}
                reducedMotion={reducedMotion}
              />
              </Suspense>
            )
          ) : currentUser && currentUser.role !== 'client' ? (
            <PermissionDenied
              requiredRoleName="Active Clients"
              customMessage="This sanctuary section is reserved for clients. You are currently authenticated with a different role."
              onReturnHome={() => navigateTo('/')}
              onSwitchAccount={() => navigateTo('/login')}
            />
          ) : (
            <NotAuthenticated
              requiredPortalName="Client Health Portal"
              onSignIn={() => navigateTo('/login')}
              onReturnHome={() => navigateTo('/')}
            />
          )}
        </div>
      )}

      {/* 4. AFFILIATE PRACTITIONER PORTAL DESTINATION ROUTE (/affiliate) — Identity-based authorization */}
      {currentRoute === '/affiliate' && (
        <div className="relative z-10">
          {currentUser && currentUser.role === 'affiliate' ? (
            currentUser.activeStatus === 'deactivated' || currentUser.activeStatus === 'suspended' ? (
              <PermissionDenied
                requiredRoleName="Active Practitioners"
                customMessage={`This affiliate practitioner account is currently ${currentUser.activeStatus}. Protected clinical folio and client chart tools are restricted.`}
                onReturnHome={() => signOut()}
                onSwitchAccount={() => navigateTo('/login')}
              />
            ) : (
              <Suspense fallback={<div role="status" className="min-h-[180px] flex items-center justify-center text-sm text-[#64748B]">Loading section…</div>}>
              <AffiliatePortal
                affiliate={currentUser}
                settings={settings}
                onExitPortal={() => signOut()}
                reducedMotion={reducedMotion}
              />
              </Suspense>
            )
          ) : currentUser && currentUser.role !== 'affiliate' ? (
            <PermissionDenied
              requiredRoleName="Active Practitioners"
              customMessage="This clinical desk is reserved for affiliated practitioner partners. You do not have practitioner privileges."
              onReturnHome={() => navigateTo('/')}
              onSwitchAccount={() => navigateTo('/login')}
            />
          ) : (
            <NotAuthenticated
              requiredPortalName="Affiliate Practitioner Desk"
              onSignIn={() => navigateTo('/login')}
              onReturnHome={() => navigateTo('/')}
            />
          )}
        </div>
      )}

      {/* Administrator authorization belongs to the same trusted gate as Studio. */}
      {currentRoute === '/admin' && (
        <div className="relative z-10">
          <Suspense fallback={<div role="status" className="min-h-[180px] flex items-center justify-center text-sm text-[#64748B]">Loading section…</div>}>
            <AdminPortal onExit={() => signOut()} />
          </Suspense>
        </div>
      )}

      {/* Fixed bottom-corner development-only role preview switcher */}
      <DevRolePreview
        currentRole={currentRole}
        onRoleChange={setRole}
      />

      {/* Cinematic Celestial Ignition Opening Sequence */}
      {showIntro && currentRoute === '/' && (
        <IntroSequence
          onComplete={completeIntro}
          reducedMotion={reducedMotion}
        />
      )}

      {/* Cookie Consent System */}
      <CookieConsentManager />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary context="Purva Phalguni Application Root">
      <PracticeProvider>
        <MainSanctuaryLayout />
      </PracticeProvider>
    </ErrorBoundary>
  );
}
