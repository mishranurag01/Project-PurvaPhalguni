import React, { lazy, Suspense, useEffect } from 'react';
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
  onReady: () => void;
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
  onReady,
}: HomeBelowFoldSectionsProps) {
  useEffect(() => onReady(), [onReady]);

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
        <Suspense fallback={<div aria-hidden="true" className="min-h-[440px] rounded-[2rem] bg-[#f8f5ee]" />}>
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
