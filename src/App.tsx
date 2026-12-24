import { bookingReferenceQuery } from "./shared/bookingPayment";
import { wakeRender } from './services/renderWake';
import { stripAppBase } from './shared/appNavigation';
import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { PracticeProvider, usePractice } from './context/PracticeContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { appHref } from './shared/appNavigation';
import AuthActionPage from './components/auth/AuthActionPage';
const UnifiedLoginPage = lazy(() => import('./components/auth/UnifiedLoginPage').then(module => ({ default: module.UnifiedLoginPage })));
import { PublicHeader } from './components/public/PublicHeader';
import { HeroSection } from './components/public/HeroSection';
import { RamShalakaBanner } from './components/public/RamShalakaBanner';
const DoshaKnowledgePage = lazy(() => import('./components/public/DoshaKnowledgePage').then(module => ({ default: module.DoshaKnowledgePage })));
import { PublicFooter } from './components/public/PublicFooter';
const RamShalakaPage = lazy(() => import('./components/public/RamShalakaPage').then(module => ({ default: module.RamShalakaPage })));
const AstrologersCornerPage = lazy(() => import('./components/public/AstrologersCornerPage'));
const ServicesPage = lazy(() => import('./components/public/ServicesPage').then(module => ({ default: module.ServicesPage })));
const AboutPage = lazy(() => import('./features/about/AboutPage'));
const AudioLibraryPage = lazy(() => import('./components/public/AudioLibraryPage'));
const GalleryPage = lazy(() => import('./components/public/GalleryPage'));
const WishlistPage = lazy(() => import('./components/public/WishlistPage'));
const FeedbackPage = lazy(() => import('./features/feedback/FeedbackPage'));
const NotFoundPage = lazy(() => import('./components/public/NotFoundPage'));
const RefundPolicyPage = lazy(() => import('./components/public/RefundPolicyPage'));
const TermsAndConditionsPage = lazy(() => import('./components/public/TermsAndConditionsPage'));
const PrivacyPolicyPage = lazy(() => import('./components/public/PrivacyPolicyPage'));
const GeneralContentDisclaimerPage = lazy(() => import('./components/public/GeneralContentDisclaimerPage'));
const MedicalDisclaimerPage = lazy(() => import('./components/public/MedicalDisclaimerPage'));
import CosmicErrorPage from './components/public/CosmicErrorPage';
const loadHomeBelowFoldSections = () => import('./components/public/HomeBelowFoldSections').then(module => ({ default: module.HomeBelowFoldSections }));
const HomeBelowFoldSections = lazy(loadHomeBelowFoldSections);
const loadIntroSequence = () => import('./components/intro/IntroSequence').then(module => ({ default: module.IntroSequence }));
const IntroSequence = lazy(loadIntroSequence);

// Preload the cinematic intro only when an initial home visit can display it.
const initialPublicRoute = typeof window === 'undefined' ? null : stripAppBase(window.location.pathname, import.meta.env.BASE_URL);
if (initialPublicRoute === '/') {
  try {
    if (sessionStorage.getItem('purvaphalguni:intro-seen') !== '1') void loadIntroSequence();
  } catch {
    void loadIntroSequence();
  }
}
// Share one import promise between Services prefetch and React.lazy navigation.
const loadBookingWizard = () => import('./components/public/BookingWizard').then(module => ({ default: module.BookingWizard }));
const BookingWizard = lazy(loadBookingWizard);

function BookingSkeleton() {
  // Mirrors BookingWizard's initial Service step, including its real responsive grid.
  // Use the same booking-* classes so mobile/desktop breakpoints stay aligned.
  const shimmer = "bg-[#E8E2D8] motion-safe:animate-pulse";
  return (
    <div className="booking-page" role="status" aria-label="Preparing consultation booking" aria-busy="true">
      <span className="sr-only">Preparing your consultation booking form…</span>
      <header className="booking-heading" aria-hidden="true">
        <div className={`booking-home h-11 w-32 rounded-lg ${shimmer}`} />
        <div className={`mx-auto mt-4 h-10 w-64 max-w-full rounded-lg ${shimmer}`} />
        <div className={`mx-auto mt-3 h-4 w-full max-w-xl rounded ${shimmer}`} />
        <nav className="booking-progress">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="booking-step">
              <span className={`booking-step-circle inline-block ${shimmer}`} />
              <span className={`booking-step-label mt-2 block h-3 w-12 rounded ${shimmer}`} />
            </div>
          ))}
        </nav>
      </header>
      <div className="booking-columns" aria-hidden="true">
        <section className="booking-stage">
          <div className={`booking-stage-heading h-8 w-44 max-w-full rounded ${shimmer}`} />
          <div className="mt-5 space-y-5">
            <div className="booking-practitioner">
              <span className={`booking-monogram inline-block ${shimmer}`} />
              <div className={`h-4 w-48 max-w-full rounded ${shimmer}`} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-2">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="booking-service pointer-events-none" aria-hidden="true">
                  <span className={`booking-service-name block h-4 w-4/5 rounded ${shimmer}`} />
                  <span className={`booking-service-indicator ${shimmer}`} />
                  <span className={`booking-service-price mt-3 block h-6 w-20 rounded ${shimmer}`} />
                  <span className={`booking-service-duration mt-3 block h-3 w-24 rounded ${shimmer}`} />
                  <span className={`booking-service-status mt-3 block h-3 w-32 max-w-full rounded ${shimmer}`} />
                </div>
              ))}
            </div>
            <div className="booking-actions flex flex-col-reverse gap-3 pt-4 sm:flex-row sm:justify-end">
              <div className={`h-11 w-full rounded-lg sm:w-32 ${shimmer}`} />
            </div>
          </div>
        </section>
        <aside className="booking-summary">
          <div className="booking-summary-header">
            <span className={`h-5 w-36 rounded ${shimmer}`} />
            <span className={`h-5 w-12 rounded ${shimmer}`} />
          </div>
          <div className="booking-summary-empty">
            <div className={`h-6 w-6 rounded ${shimmer}`} />
            <div className={`mt-3 h-4 w-52 max-w-full rounded ${shimmer}`} />
          </div>
        </aside>
      </div>
    </div>
  );
}
const ClientPortal = lazy(() => import('./components/client/ClientPortal').then(module => ({ default: module.ClientPortal })));
const AffiliatePortal = lazy(() => import('./components/affiliate/AffiliatePortal').then(module => ({ default: module.AffiliatePortal })));
import { CosmicNotFound } from './components/common/CosmicNotFound';
import { NotAuthenticated } from './components/common/NotAuthenticated';
import { PermissionDenied } from './components/common/PermissionDenied';
import { CelestialBackdrop } from './components/CelestialOrb';
import { CookieConsentManager } from './components/common/CookieConsentManager';
import { ServicePlan, UserProfile } from './types/practice';
import { FloatingSocialConstellation } from './components/public/FloatingSocialConstellation';

function MainSanctuaryLayout() {
  const [showIntro, setShowIntro] = useState(() => {
    try { return sessionStorage.getItem('purvaphalguni:intro-seen') !== '1'; }
    catch { return true; }
  });
  const [loadServices, setLoadServices] = useState(false);
  const [loadHomeSections, setLoadHomeSections] = useState(false);
  const [homeSectionsReady, setHomeSectionsReady] = useState(false);
  const [isOffline, setIsOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  useEffect(() => {
    const syncConnectivity = () => setIsOffline(!navigator.onLine);
    window.addEventListener('online', syncConnectivity);
    window.addEventListener('offline', syncConnectivity);
    return () => { window.removeEventListener('online', syncConnectivity); window.removeEventListener('offline', syncConnectivity); };
  }, []);
  const returnTab = useRef<'home' | 'services' | 'about' | 'booking'>('home');
  const [returnToClientPortal, setReturnToClientPortal] = useState(false);
  const [bookingClientProfile, setBookingClientProfile] = useState<UserProfile | null>(null);

  const {
    currentRole,
    currentUser,
    currentRoute,
    publicTab,
    settings,
    services,
    catalogStatus,
    users,
    reviews,
    preselectedService,
    reducedMotion,
    navigateTo,
    signOut,
    setPublicTab,
    selectServiceForBooking,
    updateSettings
  } = usePractice();
  const policyDocument = new URLSearchParams(window.location.search).get('document');

  // Public sections share the same route. Reset the retained homepage scroll position
  // Services reset here; the booking wizard owns heading focus/scroll after lazy loading.
  useLayoutEffect(() => {
    if (currentRoute === '/' && publicTab === 'services') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [currentRoute, publicTab]);

  // Anticipate booking while the visitor explores Services, without loading it on Home.
  useEffect(() => {
    if (currentRoute === '/' && publicTab === 'services') {
      void loadBookingWizard().catch(() => {
        // React.lazy can still attempt its own import on navigation.
      });
    }
  }, [currentRoute, publicTab]);

  const completeIntro = useCallback(() => setShowIntro(false), []);

  const paymentLinkHandled = useRef(false);
  useEffect(() => {
    if(!paymentLinkHandled.current && currentRoute==='/' && bookingReferenceQuery(window.location.search)) {
      paymentLinkHandled.current=true;completeIntro();setPublicTab('booking');
    }
  },[currentRoute,setPublicTab,completeIntro]);
  const revealHomeSections = useCallback(() => setHomeSectionsReady(true), []);
  useEffect(() => {
    if (showIntro && currentRoute === '/') {
      // Mark on display so refresh or navigation during the sequence cannot replay it.
      try { sessionStorage.setItem('purvaphalguni:intro-seen', '1'); } catch { /* Storage may be disabled. */ }
    } else if (currentRoute !== '/') {
      setShowIntro(false);
    } else {
      // Notify the independent testing notice only after React has removed the intro.
      window.dispatchEvent(new Event('purvaphalguni:intro-complete'));
    }
  }, [showIntro, currentRoute]);

  // Allow the initial homepage render and Observatory work to start first.
  // Begin fetching services section after a short delay, regardless of scroll position.
  useEffect(() => {
    if (currentRoute !== '/' || publicTab !== 'home') return;
    const timer = window.setTimeout(() => setLoadServices(true), 1500);
    return () => window.clearTimeout(timer);
  }, [currentRoute, publicTab]);

  // Let the Hero paint, then fetch the complete below-fold experience. The
  // Observatory still mounts early and retains its own chart-module preloads.
  useEffect(() => {
    if (currentRoute === '/' && publicTab === 'home') setLoadHomeSections(true);
  }, [currentRoute, publicTab]);

  // Restore section anchors after a full navigation from a standalone policy page.
  // React mounts the hero sections after the browser's initial hash-scroll attempt.
  useEffect(() => {
    if (currentRoute !== '/' || publicTab !== 'home' || !window.location.hash) return;
    const sectionId = decodeURIComponent(window.location.hash.slice(1));
    if (!['medical-astrology', 'observatory', 'daily-astrology', 'cartomancy', 'sixfold-journey'].includes(sectionId)) return;
    let frame = 0;
    let attempts = 0;
    const scrollWhenReady = () => {
      const target = document.getElementById(sectionId);
      if (target) target.scrollIntoView({ behavior: 'auto', block: 'start' });
      else if (++attempts < 120) frame = window.requestAnimationFrame(scrollWhenReady);
    };
    frame = window.requestAnimationFrame(scrollWhenReady);
    return () => window.cancelAnimationFrame(frame);
  }, [currentRoute, publicTab, loadServices]);

  // Retire the public administration URL without adding a history-loop entry.
  useEffect(() => {
    if (currentRoute !== '/admin') return;
    window.history.replaceState(null, '', appHref('/'));
    navigateTo('/');
  }, [currentRoute, navigateTo]);

  const openSignIn = () => {
    void wakeRender();
    if (currentRoute === '/') returnTab.current = publicTab;
    navigateTo('/login');
  };

  const returnFromSignIn = () => {
    navigateTo('/');
    setPublicTab(returnTab.current);
  };

  // Public chrome is shared across standalone pages: tab changes alone do not
  // leave /privacy-policy, /refund-policy, or other dedicated routes.
  const navigatePublic = (tab: 'home' | 'services' | 'about' | 'booking') => {
    if (tab === 'about') {
      navigateTo('/about');
    } else {
      navigateTo('/');
      setPublicTab(tab);
    }
  };

  const handleBookService = (service: ServicePlan) => {
    selectServiceForBooking(service);
  };

  const handleClientBookSession = (profile: UserProfile) => {
    setBookingClientProfile(profile);
    setReturnToClientPortal(true);
    navigateTo('/');
    setPublicTab('booking');
  };

  const handleBookingCancel = () => {
    if (returnToClientPortal) {
      setReturnToClientPortal(false);
      navigateTo('/client');
      return;
    }
    setPublicTab('home');
  };

  // Visual previews only; never expose simulated failures on production routes.
  const preview = import.meta.env.DEV ? stripAppBase(window.location.pathname, import.meta.env.BASE_URL).match(/^\/__preview\/(500|503|offline)\/?$/)?.[1] : undefined;
  if (preview === '500' || preview === '503' || preview === 'offline') {
    return <Suspense fallback={<div className="min-h-screen bg-[#03050c]" />}><CosmicErrorPage kind={preview} /></Suspense>;
  }

  // Feedback owns its offline state so the form and durable queue stay mounted.
  if (isOffline && currentRoute !== '/feedback') {
    return <Suspense fallback={<div className="min-h-screen bg-[#03050c]" />}><CosmicErrorPage kind="offline" onRetry={() => { if (navigator.onLine) { setIsOffline(false); } else { window.alert('Still offline. Please reconnect and try again.'); } }} /></Suspense>;
  }

  if (currentRoute === '/404') {
    return <Suspense fallback={<div className="min-h-screen bg-[#03050c]" aria-busy="true" />}><NotFoundPage /></Suspense>;
  }

  if (currentRoute === '/feedback') {
    return <Suspense fallback={<div className="min-h-screen bg-[#070a12]" aria-busy="true" />}><FeedbackPage /></Suspense>;
  }

  if (currentRoute === '/astrologers-corner') {
    return <div className="relative z-10 flex min-h-screen flex-col bg-[#080D18]">
      <PublicHeader settings={settings} activeTab="home" onNavigate={navigatePublic} onOpenSignIn={openSignIn} reducedMotion={reducedMotion} />
      <Suspense fallback={<main role="status" className="flex flex-1 items-center justify-center bg-[#080D18] text-sm text-[#D9A87B]">Loading Astrologer's Corner…</main>}>
        <AstrologersCornerPage />
      </Suspense>
      <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={navigatePublic} />
      <CookieConsentManager />
    </div>;
  }

  if (currentRoute === '/wishlist') {
    return <div className="relative z-10 flex min-h-screen flex-col bg-[#090909]">
      <PublicHeader settings={settings} activeTab={publicTab} onNavigate={navigatePublic} onOpenSignIn={openSignIn} reducedMotion={reducedMotion} />
      <div className="flex-1"><Suspense fallback={<div className="min-h-[40vh] bg-[#090909]" aria-busy="true" />}><WishlistPage /></Suspense></div>
      <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={navigatePublic} />
      <CookieConsentManager />
    </div>;
  }

  if (currentRoute === '/audio-library' || currentRoute === '/gallery') {
    const ResourcePage = currentRoute === '/audio-library' ? AudioLibraryPage : GalleryPage;
    return <div className="relative z-10 flex min-h-screen flex-col bg-[#090909]">
      <PublicHeader settings={settings} activeTab={publicTab} onNavigate={navigatePublic} onOpenSignIn={openSignIn} reducedMotion={reducedMotion} />
      <div className="flex-1"><Suspense fallback={<div className="min-h-[40vh] bg-[#090909]" aria-busy="true" />}><ResourcePage /></Suspense></div>
      <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={navigatePublic} />
      <CookieConsentManager />
    </div>;
  }

  // Keep the cinematic route outside all shared site chrome and effects.
  if (currentRoute === '/about') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#050711]" aria-busy="true" />}>
        <AboutPage />
      </Suspense>
    );
  }

  // Keep the homepage (including its disclaimer/countdown) unmounted until the
  // opening sequence completes or the visitor skips it.
  if (showIntro && currentRoute === '/' && publicTab === 'home') {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-[#000]" aria-hidden="true" />}>
        <IntroSequence onComplete={completeIntro} reducedMotion={reducedMotion} />
      </Suspense>
    );
  }

  return (
    <div className={`${currentRoute === '/login' ? 'min-h-0 lg:min-h-screen' : 'min-h-screen'} relative selection:bg-[#D9A87B]/30 selection:text-[#F3E4D0] ${'bg-[#FAF8F5] text-[#0F172A]'}`}>
      {/* Subtle Celestial Geometry Backdrop */}
      {!['/login', '/refund-policy'].includes(currentRoute) && (currentRoute !== '/' || publicTab !== 'home' || homeSectionsReady) && <CelestialBackdrop reducedMotion={reducedMotion} />}
      {!['/login', '/admin', '/client', '/affiliate'].includes(currentRoute) && <FloatingSocialConstellation />}

      {currentRoute === '/404' && <CosmicNotFound onReturnHome={() => { navigateTo('/'); setPublicTab('home'); }} />}

      {/* 1. UNIFIED LOGIN ROUTE (/login) — distraction-free authentication */}
      {currentRoute === '/login' && (
        <main className="relative z-10 flex w-full items-start justify-center p-0 lg:min-h-screen lg:items-center lg:p-0">
          <Suspense fallback={<div role="status" className="min-h-[180px] flex items-center justify-center text-sm text-[#64748B]">Loading section…</div>}>
              <UnifiedLoginPage
            onCancel={returnFromSignIn}
          />
              </Suspense>
        </main>
      )}

      {/* Legacy policy links now render their published Markdown source. */}
      {currentRoute === '/policy' && (
        <div className="relative z-10 flex min-h-screen flex-col">
          <PublicHeader settings={settings} activeTab={publicTab} onNavigate={navigatePublic} onOpenSignIn={openSignIn} onReplayIntro={() => { navigateTo('/'); setShowIntro(true); }} reducedMotion={reducedMotion} />
          <Suspense fallback={<main role="status" className="flex-1 bg-[#090909] p-12 text-center text-[#D9A87B]">Loading policy…</main>}>
            {policyDocument === 'consent' || policyDocument === 'cookies' || policyDocument === 'privacy'
              ? <PrivacyPolicyPage />
              : policyDocument === 'terms'
                ? <TermsAndConditionsPage />
                : <GeneralContentDisclaimerPage />}
          </Suspense>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={navigatePublic} />
        </div>
      )}

      {/* Official privacy policy, rendered from its single Markdown source. */}
      {currentRoute === '/privacy-policy' && (
        <div className="relative z-10 flex min-h-screen flex-col">
          <PublicHeader settings={settings} activeTab={publicTab} onNavigate={navigatePublic} onOpenSignIn={openSignIn} onReplayIntro={() => { navigateTo('/'); setShowIntro(true); }} reducedMotion={reducedMotion} />
          <Suspense fallback={<main role="status" className="flex-1 bg-[#090909] p-12 text-center text-[#D9A87B]">Loading Privacy Policy…</main>}>
            <PrivacyPolicyPage />
          </Suspense>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={navigatePublic} />
        </div>
      )}

      {/* Official Terms and Conditions, rendered from its Markdown source. */}
      {currentRoute === '/terms-and-conditions' && (
        <div className="relative z-10 flex min-h-screen flex-col">
          <PublicHeader settings={settings} activeTab={publicTab} onNavigate={navigatePublic} onOpenSignIn={openSignIn} onReplayIntro={() => { navigateTo('/'); setShowIntro(true); }} reducedMotion={reducedMotion} />
          <Suspense fallback={<main role="status" className="flex-1 bg-[#090909] p-12 text-center text-[#D9A87B]">Loading Terms and Conditions…</main>}>
            <TermsAndConditionsPage />
            <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={navigatePublic} />
          </Suspense>
        </div>
      )}

      {/* Medical disclaimer, rendered from its Markdown source. */}
      {currentRoute === '/medical-disclaimer' && (
        <div className="relative z-10 flex min-h-screen flex-col">
          <PublicHeader settings={settings} activeTab={publicTab} onNavigate={navigatePublic} onOpenSignIn={openSignIn} onReplayIntro={() => { navigateTo('/'); setShowIntro(true); }} reducedMotion={reducedMotion} />
          <Suspense fallback={<main role="status" className="flex-1 bg-[#090909] p-12 text-center text-[#D9A87B]">Loading Medical Disclaimer…</main>}>
            <MedicalDisclaimerPage />
          </Suspense>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={navigatePublic} />
        </div>
      )}

      {/* Official refund policy, rendered from the committed Markdown source. */}
      {currentRoute === '/refund-policy' && (
        <div className="relative z-10 flex min-h-screen flex-col">
          <PublicHeader settings={settings} activeTab={publicTab} onNavigate={navigatePublic} onOpenSignIn={openSignIn} onReplayIntro={() => { navigateTo('/'); setShowIntro(true); }} reducedMotion={reducedMotion} />
          <Suspense fallback={<main role="status" className="flex-1 bg-[#090909] p-12 text-center text-[#D9A87B]">Loading refund policy…</main>}>
            <RefundPolicyPage />
            <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={navigatePublic} />
          </Suspense>
        </div>
      )}

      {/* Free devotional experience: independent of paid services. */}
      {currentRoute === '/ram-shalaka' && (
        <div className="relative z-10 min-h-screen flex flex-col">
          <PublicHeader settings={settings} activeTab="home" onNavigate={navigatePublic} onOpenSignIn={openSignIn} reducedMotion={reducedMotion} />
          <div className="flex-1"><Suspense fallback={<div role="status" className="py-24 text-center text-sm text-[#64748B]">Loading Shri Ram Shalaka…</div>}><RamShalakaPage onBack={() => { navigateTo('/'); setPublicTab('home'); }} /></Suspense></div>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={navigatePublic} />
        </div>
      )}

      {/* Public classical constitution study routes */}
      {(['kapha','pitta','vata'] as const).map(dosha => currentRoute === `/ayurveda/${dosha}` && (
        <div key={dosha} className="relative z-10 min-h-screen">
          <PublicHeader settings={settings} activeTab="home" onNavigate={navigatePublic} onOpenSignIn={openSignIn} onReplayIntro={() => { navigateTo('/'); setShowIntro(true); }} reducedMotion={reducedMotion} />
          <main><Suspense fallback={<div role="status" className="py-24 text-center text-sm text-[#64748B]">Loading Ayurveda knowledge…</div>}><DoshaKnowledgePage dosha={dosha} onBack={() => { navigateTo('/'); setPublicTab('home'); }} onSelect={(next) => navigateTo(`/ayurveda/${next}`)} /></Suspense></main>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={navigatePublic} />
        </div>
      ))}

      {/* 2. PUBLIC WEBSITE EXPERIENCE (/) */}
      {currentRoute === '/' && (
        <div className={`relative z-10 flex flex-col min-h-screen ${publicTab === 'booking' ? 'booking-shell' : ''}`}>
          <PublicHeader
            settings={settings}
            activeTab={publicTab}
            showAboutInvitation={currentRoute === '/' && publicTab === 'home'}
            onNavigate={navigatePublic}
            onOpenSignIn={openSignIn}
            onReplayIntro={() => setShowIntro(true)}
            reducedMotion={reducedMotion}
          />

          <main className="flex-1 animate-fade-in-up" key={publicTab}>
            {(publicTab === 'services' || publicTab === 'booking') && catalogStatus !== 'ready' &&
              <p role="status" className="mx-auto max-w-3xl px-4 py-3 text-sm text-[#776f64]">
                {catalogStatus === 'loading' ? 'Loading current service prices…' : 'Live pricing is temporarily unavailable. Any displayed quote will be checked again before booking.'}
              </p>}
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

                <RamShalakaBanner />

                <Suspense fallback={null}>
                  {loadHomeSections && <HomeBelowFoldSections
                    services={services}
                    catalogStatus={catalogStatus}
                    reviews={reviews}
                    loadServices={loadServices}
                    reducedMotion={reducedMotion}
                    onBookService={handleBookService}
                    onOpenDosha={(dosha) => navigateTo(`/ayurveda/${dosha}`)}
                    onOpenRamShalaka={() => { navigateTo('/ram-shalaka'); window.scrollTo(0, 0); }}
                    onReady={revealHomeSections}
                  />}
                </Suspense>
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
              <Suspense fallback={<BookingSkeleton />}>
              <BookingWizard
                services={services}
                practitioners={users.filter((u) => u.role === 'affiliate')}
                settings={settings}
                preselectedService={preselectedService}
                initialClientProfile={bookingClientProfile || (currentUser?.role === 'client' ? currentUser : null)}
                cancelLabel={returnToClientPortal ? 'Back to Client Portal' : 'Back to home'}
                onSignIn={() => navigateTo('/login')}
                onBookingCompleted={() => {
                  // Handled via PracticeStore listener
                }}
                onCancel={handleBookingCancel}
                reducedMotion={reducedMotion}
              />
              </Suspense>
            )}
          </main>

          {/* Footer */}
          {(publicTab !== 'home' || homeSectionsReady) && (
            <PublicFooter
              settings={settings}
              onOpenSignIn={openSignIn}
              onNavigate={navigatePublic}
            />
          )}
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
                onBookSession={handleClientBookSession}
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

      {/* Cookie Consent System */}
      <CookieConsentManager />
    </div>
  );
}

export default function App() {
  const actionPath = typeof window !== 'undefined'
    ? stripAppBase(window.location.pathname, import.meta.env.BASE_URL).replace(/\/+$/, '')
    : '';
  if (actionPath === '/auth/action') {
    return <ErrorBoundary context="Firebase Email Action"><AuthActionPage /></ErrorBoundary>;
  }
  return (
    <ErrorBoundary context="Purva Phalguni Application Root">
      <PracticeProvider>
        <MainSanctuaryLayout />
      </PracticeProvider>
    </ErrorBoundary>
  );
}
