import React, { lazy, Suspense } from 'react';
import type { CatalogState } from '../../services/sharedCatalogSubscription';
import type { ReviewItem, ServicePlan } from '../../types/practice';
import { ObservatorySystemSection } from './ObservatorySystemSection';
import { HowItWorksSection } from './HowItWorksSection';
import { ReviewsSection } from './ReviewsSection';
import { FaqSection } from './FaqSection';

const ServicesSection = lazy(() => import('./ServicesSection').then(module => ({ default: module.ServicesSection })));

interface HomeBelowFoldSectionsProps {
  services: ServicePlan[];
  catalogStatus: CatalogState['status'];
  reviews: ReviewItem[];
  loadServices: boolean;
  reducedMotion: boolean;
  onBookService: (service: ServicePlan) => void;
  onOpenDosha: (dosha: 'kapha' | 'pitta' | 'vata') => void;
  onOpenRamShalaka: () => void;
}

export function HomeBelowFoldSections({
  services,
  catalogStatus,
  reviews,
  loadServices,
  reducedMotion,
  onBookService,
  onOpenDosha,
  onOpenRamShalaka,
}: HomeBelowFoldSectionsProps) {
  return <>
    {/* Medical Astrology, Observatory, Ram Shalaka, and Cartomancy */}
    <ObservatorySystemSection
      onOpenDosha={onOpenDosha}
      onOpenRamShalaka={onOpenRamShalaka}
      reducedMotion={reducedMotion}
    />

    {/* Animated six-service portrait gallery on the homepage */}
    <div id="sixfold-journey" className="scroll-mt-24 mx-auto w-full max-w-[1600px] px-3 py-12 sm:px-6 lg:px-10">
      {services.length === 0 && <p role="status" className="py-4 text-center text-sm text-[#776f64]">{catalogStatus === 'loading' ? 'Loading current service prices…' : 'Service prices are temporarily unavailable.'}</p>}
      {loadServices ? (
        <Suspense fallback={
          <div role="status" aria-label="Loading service gallery" aria-busy="true" className="relative rounded-[2rem] bg-[#f8f5ee] px-5 py-10 sm:px-8 sm:py-14">
            <span className="sr-only">Loading the six service cards…</span>
            <div aria-hidden="true" className="space-y-3 text-center">
              <div className="mx-auto h-3 w-40 rounded bg-[#e8e0d2] motion-safe:animate-pulse" />
              <div className="mx-auto h-9 w-64 max-w-full rounded bg-[#e8e0d2] motion-safe:animate-pulse" />
              <div className="mx-auto h-4 w-full max-w-lg rounded bg-[#e8e0d2] motion-safe:animate-pulse" />
            </div>
            <div aria-hidden="true" className="mt-9 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {Array.from({ length: 6 }, (_, index) => <div key={index} className="h-48 rounded-2xl bg-[#e8e0d2] motion-safe:animate-pulse sm:h-64" />)}
            </div>
          </div>
        }>
          <ServicesSection services={services} catalogStatus={catalogStatus} onBookService={onBookService} reducedMotion={reducedMotion} />
        </Suspense>
      ) : (
        <div aria-hidden="true" className="min-h-[440px] rounded-[2rem] bg-[#f8f5ee]" />
      )}
    </div>

    <HowItWorksSection />
    <ReviewsSection reviews={reviews} reducedMotion={reducedMotion} />
    <FaqSection />
  </>;
}
