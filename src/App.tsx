import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { PracticeProvider, usePractice } from './context/PracticeContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { DevRolePreview } from './components/common/DevRolePreview';
const UnifiedLoginPage = lazy(() => import('./components/auth/UnifiedLoginPage').then(module => ({ default: module.UnifiedLoginPage })));
import { PublicHeader } from './components/public/PublicHeader';
import { HeroSection } from './components/public/HeroSection';
import { ObservatorySystemSection } from './components/public/ObservatorySystemSection';
import { DoshaKnowledgePage } from './components/public/DoshaKnowledgePage';
import { AboutSection } from './components/public/AboutSection';
import { HowItWorksSection } from './components/public/HowItWorksSection';
import { ReviewsSection } from './components/public/ReviewsSection';
import { FaqSection } from './components/public/FaqSection';
import { PublicFooter } from './components/public/PublicFooter';
const RamShalakaPage = lazy(() => import('./components/public/RamShalakaPage').then(module => ({ default: module.RamShalakaPage })));
const ServicesPage = lazy(() => import('./components/public/ServicesPage').then(module => ({ default: module.ServicesPage })));
import { SixfoldJourney } from './components/public/SixfoldJourney';
const AboutPage = lazy(() => import('./components/public/AboutPage').then(module => ({ default: module.AboutPage })));
const BookingWizard = lazy(() => import('./components/public/BookingWizard').then(module => ({ default: module.BookingWizard })));
const ClientPortal = lazy(() => import('./components/client/ClientPortal').then(module => ({ default: module.ClientPortal })));
const AffiliatePortal = lazy(() => import('./components/affiliate/AffiliatePortal').then(module => ({ default: module.AffiliatePortal })));
const AdminPortal = lazy(() => import('./components/admin/AdminPortal').then(module => ({ default: module.AdminPortal })));
import { NotAuthenticated } from './components/common/NotAuthenticated';
import { PermissionDenied } from './components/common/PermissionDenied';
import { CelestialBackdrop } from './components/CelestialOrb';
import { IntroSequence } from './components/intro/IntroSequence';
import { CookieConsentManager } from './components/common/CookieConsentManager';
import { ServicePlan } from './types/practice';
import { ShieldCheck } from 'lucide-react';

function MainSanctuaryLayout() {
  const [showIntro, setShowIntro] = useState<boolean>(true);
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

  // If authenticated user visits /login, redirect automatically to their portal
  useEffect(() => {
    if (currentRoute === '/login' && currentUser && currentRole !== 'public') {
      if (currentRole === 'client') navigateTo('/client');
      else if (currentRole === 'affiliate') navigateTo('/affiliate');
      else if (currentRole === 'admin') navigateTo('/admin');
    }
  }, [currentRoute, currentUser, currentRole, navigateTo]);

  const openSignIn = () => {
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

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#0F172A] relative selection:bg-[#EBDAB5] selection:text-[#0F172A]">
      {/* Subtle Celestial Geometry Backdrop */}
      <CelestialBackdrop reducedMotion={reducedMotion} />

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
          <PublicHeader settings={settings} activeTab={publicTab} onNavigate={(tab) => { navigateTo('/'); setPublicTab(tab); }} onOpenSignIn={openSignIn} onReplayIntro={() => setShowIntro(true)} reducedMotion={reducedMotion} />
          <main className="flex-1 flex items-center justify-center px-4 py-16">
            <section className="max-w-xl w-full rounded-3xl border border-[#E8E2D8] bg-white/90 p-8 sm:p-10 text-center shadow-xl shadow-slate-900/5">
              <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#C59B4B]/40 bg-[#FAF3E3]"><ShieldCheck className="h-6 w-6 text-[#C59B4B]" /></div>
              <h1 className="font-serif text-2xl text-[#0F172A]">Policy Information</h1>
              <p className="mt-3 text-sm leading-relaxed text-[#64748B]">Our privacy policy and terms are being prepared. The finalized policy will be published here before this page is used to present the complete policy.</p>
              <button type="button" onClick={() => navigateTo('/login')} className="mt-6 rounded-xl bg-[#0F172A] px-5 py-3 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#1E293B]">Return to Sign In</button>
            </section>
          </main>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={(tab) => { navigateTo('/'); setPublicTab(tab); }} />
        </div>
      )}

      {/* Free devotional experience: independent of paid services. */}
      {currentRoute === '/ram-shalaka' && (
        <div className="relative z-10 min-h-screen flex flex-col">
          <PublicHeader settings={settings} activeTab="home" onNavigate={(tab) => { navigateTo('/'); setPublicTab(tab); }} onOpenSignIn={openSignIn} reducedMotion={reducedMotion} />
          <div className="flex-1"><Suspense fallback={<div role="status" className="py-24 text-center text-sm text-[#64748B]">Loading Shri Ram Shalaka…</div>}><RamShalakaPage onBack={() => { navigateTo('/'); setPublicTab('home'); }} /></Suspense></div>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={(tab) => { navigateTo('/'); setPublicTab(tab); }} />
        </div>
      )}

      {/* Public classical constitution study routes */}
      {(['kapha','pitta','vata'] as const).map(dosha => currentRoute === `/ayurveda/${dosha}` && (
        <div key={dosha} className="relative z-10 min-h-screen">
          <PublicHeader settings={settings} activeTab="home" onNavigate={(tab) => { navigateTo('/'); setPublicTab(tab); }} onOpenSignIn={openSignIn} onReplayIntro={() => setShowIntro(true)} reducedMotion={reducedMotion} />
          <main><DoshaKnowledgePage dosha={dosha} onBack={() => { navigateTo('/'); setPublicTab('home'); }} onSelect={(next) => navigateTo(`/ayurveda/${next}`)} /></main>
          <PublicFooter settings={settings} onOpenSignIn={openSignIn} onNavigate={(tab) => { navigateTo('/'); setPublicTab(tab); }} />
        </div>
      ))}

      {/* 2. PUBLIC WEBSITE EXPERIENCE (/) */}
      {currentRoute === '/' && (
        <div className="relative z-10 flex flex-col min-h-screen">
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
                  onBookClick={() => setPublicTab('booking')}
                  onExploreServices={() => {
                    const el = document.getElementById('observatory');
                    if (el) {
                      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    } else {
                      setPublicTab('services');
                    }
                  }}
                  onReplayIntro={() => setShowIntro(true)}
                  reducedMotion={reducedMotion}
                />

                {/* 2. Observatory Instruments & Systems */}
                <ObservatorySystemSection
                  onEnterObservatory={() => setPublicTab('booking')}
                  onOpenDosha={(dosha) => navigateTo(`/ayurveda/${dosha}`)}
                  reducedMotion={reducedMotion}
                />

                {/* Discreet free discovery tab, separate from consultation services. */}
                <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 xl:px-12 mt-10">
                  <button type="button" onClick={() => { navigateTo('/ram-shalaka'); window.scrollTo(0, 0); }} className="w-full flex items-center justify-between gap-4 text-left rounded-2xl border border-[#EBDAB5] bg-white/90 px-5 py-4 sm:px-7 sm:py-5 hover:border-[#C59B4B] hover:shadow-md transition-all group">
                    <span className="flex items-center gap-3 min-w-0"><span className="text-[#C59B4B] text-xl" aria-hidden="true">✿</span><span><span className="block font-serif text-lg sm:text-xl text-[#0F172A]">श्री राम शलाका प्रश्नावली</span><span className="block text-xs text-[#64748B] mt-1">मन में प्रश्न रखें, एक अक्षर चुनें। · Free devotional reflection</span></span></span>
                    <span className="text-[#A87F32] text-xl group-hover:translate-x-1 transition-transform" aria-hidden="true">↗</span>
                  </button>
                </div>

                {/* 3. Animated six-service portrait gallery on the homepage */}
                <div className="mx-auto w-full max-w-[1600px] px-3 py-12 sm:px-6 lg:px-10">
                  <SixfoldJourney services={services} onBookService={handleBookService} reducedMotion={reducedMotion} />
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

            {/* ABOUT PAGE */}
            {publicTab === 'about' && (
              <Suspense fallback={<div role="status" className="min-h-[180px] flex items-center justify-center text-sm text-[#64748B]">Loading section…</div>}>
              <AboutPage settings={settings} />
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

      {/* 5. ADMIN PORTAL DESTINATION ROUTE (/admin) — Identity-based authorization */}
      {currentRoute === '/admin' && (
        <div className="relative z-10">
          {currentUser && currentUser.role === 'admin' ? (
            <Suspense fallback={<div role="status" className="min-h-[180px] flex items-center justify-center text-sm text-[#64748B]">Loading section…</div>}>
              <AdminPortal
              admin={currentUser}
              settings={settings}
              onUpdateSettings={updateSettings}
              onExitPortal={() => signOut()}
              reducedMotion={reducedMotion}
            />
              </Suspense>
          ) : currentUser && currentUser.role !== 'admin' ? (
            <PermissionDenied
              requiredRoleName="Practice Administrators"
              customMessage="Only verified practice administrators with an active administrative session have permission to access the Executive Admin Suite."
              onReturnHome={() => navigateTo('/')}
              onSwitchAccount={() => navigateTo('/login')}
            />
          ) : (
            <NotAuthenticated
              requiredPortalName="Executive Admin Suite"
              onSignIn={() => navigateTo('/login')}
              onReturnHome={() => navigateTo('/')}
            />
          )}
        </div>
      )}

      {/* Fixed bottom-corner development-only role preview switcher */}
      <DevRolePreview
        currentRole={currentRole}
        onRoleChange={setRole}
      />

      {/* Cinematic Celestial Ignition Opening Sequence */}
      {showIntro && (
        <IntroSequence
          onComplete={() => setShowIntro(false)}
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
