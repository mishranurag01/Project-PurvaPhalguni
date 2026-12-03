import React, { useRef } from 'react';
import { ReviewItem } from '../../types/practice';
import { Star, Quote } from 'lucide-react';
import { useOffscreenAnimationPause } from '../../hooks/useOffscreenAnimationPause';

interface ReviewsSectionProps {
  reviews: ReviewItem[];
  reducedMotion?: boolean;
}

export const ReviewsSection: React.FC<ReviewsSectionProps> = ({ reviews, reducedMotion = false }) => {
  const animationRef = useRef<HTMLElement>(null);
  useOffscreenAnimationPause(animationRef, reducedMotion);

  // Filter only approved reviews that have no medical claims
  const approvedReviews = reviews
    .filter((r) => r.isApproved && !r.hasMedicalClaims)
    .sort((a, b) => a.order - b.order);

  return (
    <section ref={animationRef} id="reviews" className="pp-animation-owner py-20 px-4 sm:px-6 lg:px-8 xl:px-12 max-w-[1440px] mx-auto border-t border-[#E8E2D8]">
      <div className="text-center max-w-3xl mx-auto mb-16">
        <span className="text-xs uppercase tracking-widest text-[#7A5B20] font-semibold">
          Client Reflections
        </span>
        <h2 className="text-3xl sm:text-4xl md:text-5xl font-serif font-normal text-[#0F172A] mt-2">
          Reflections from the <em className="text-[#A66C4E]">Sanctuary</em>
        </h2>
        <p className="text-sm sm:text-base text-[#526071] mt-3 leading-relaxed">
          {approvedReviews.length ? 'Reflections shared by clients after review and approval.' : 'Client reflections will appear here once approved.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {approvedReviews.map((rev) => (
          <div
            key={rev.id}
            className="group overflow-hidden bg-white rounded-3xl border border-[#E8E2D8] hover:border-[#C59B4B] p-7 sm:p-8 flex flex-col justify-between transition-all duration-300 transform hover:scale-[1.03] hover:-translate-y-2 hover:shadow-xl relative"
          >
            <div>
              {/* Star Rating & Date */}
              <div className="flex items-center justify-between pb-4 border-b border-[#E8E2D8]/60 text-xs">
                <div className="flex items-center gap-1 text-[#7A5B20]">
                  {[...Array(rev.rating)].map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-[#C59B4B] text-[#7A5B20]" />
                  ))}
                </div>
                <span className="text-[#94A3B8] font-mono">{rev.date}</span>
              </div>

              {/* Quote Icon */}
              <Quote className="w-7 h-7 text-[#7A5B20]/20 my-3" />

              {/* Review Text */}
              <p className="text-sm text-[#0F172A] font-serif leading-relaxed italic">
                "{rev.quote}"
              </p>
            </div>

            {/* Example author details — no verification claim for demo reviews. */}
            <div className="mt-6 pt-4 border-t border-[#E8E2D8]/60 flex items-center justify-between text-xs">
              <div>
                <h4 className="font-semibold text-[#0F172A]">{rev.clientName}</h4>
                <p className="text-[11px] text-[#78716C]">{rev.serviceUsed}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
