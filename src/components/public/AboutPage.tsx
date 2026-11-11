import React from 'react';
import { WebsiteSettings } from '../../types/practice';
import { ShieldCheck, HeartPulse, Sparkles, Feather, Lock, EyeOff, Award, FileCheck } from 'lucide-react';

interface AboutPageProps {
  settings: WebsiteSettings;
}

export const AboutPage: React.FC<AboutPageProps> = ({ settings }) => {
  return (
    <div className="py-16 px-4 sm:px-6 lg:px-8 xl:px-12 max-w-[1440px] mx-auto">
      {/* Header */}
      <div className="text-center max-w-4xl mx-auto mb-16">
        <span className="text-xs uppercase tracking-widest text-[#C59B4B] font-semibold">
          Lineage &amp; Ethics
        </span>
        <h1 className="text-4xl sm:text-5xl md:text-6xl font-serif font-light text-[#0F172A] mt-2 leading-tight">
          The Reflective Tradition of <em className="text-[#A66C4E]">Medical Astrology</em>
        </h1>
        <p className="text-sm sm:text-base md:text-lg text-[#526071] mt-4 leading-relaxed">
          Reclaiming the intellectual rigor, sacred geometry, and somatic pacing of ancient Iatromathematics in a modern, ethical, and private sanctuary.
        </p>
      </div>

      {/* Main Content Blocks */}
      <div className="space-y-12">
        {/* Founder Story - Spacious Responsive Two-Column Layout */}
        <div className="bg-white rounded-3xl border border-[#E8E2D8] p-8 sm:p-12 xl:p-14 shadow-sm">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C59B4B]" />
                <span className="text-xs uppercase tracking-wider text-[#A87F32] font-semibold">
                  Our Founding Story
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-serif font-semibold text-[#0F172A] leading-tight">
                Bridging Astronomy, <em className="text-[#A66C4E]">Soul &amp; Somatics</em>
              </h2>
              <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E8E2D8] text-xs sm:text-sm text-[#78716C] italic font-serif leading-relaxed">
                "A physician without a knowledge of astrology has no right to call himself a physician."
                <span className="block text-[11px] font-sans not-italic text-[#A87F32] mt-1 font-semibold">
                  — Attributed to Hippocrates of Kos
                </span>
              </div>
            </div>

            <div className="lg:col-span-7 text-sm sm:text-base text-[#526071] leading-relaxed space-y-4">
              <p>{settings.aboutStory}</p>
              <p>
                In antiquity, classical physicians understood that the micro-cosmos of human vitality responds to macro-astronomical weather. While modern medicine rightfully excels in acute clinical intervention and biochemistry, the symbolic art of understanding our constitutional temperaments—how our nervous system experiences seasonal shifts, solar flares, lunar cycles, and dasha transitions—was largely forgotten.
              </p>
              <p>
                Our sanctuary does not practice clinical medicine or replace healthcare; rather, we provide a quiet, intelligent harbor where clients discover the natural chronobiology of their vitality, avoiding chronic exhaustion and forced artificial pace.
              </p>
            </div>
          </div>
        </div>

        {/* Philosophy & Approach Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-[#FAF8F5] rounded-3xl border border-[#E8E2D8] p-8 sm:p-10 xl:p-12 space-y-4 shadow-2xs">
            <div className="w-11 h-11 rounded-xl bg-white border border-[#E8E2D8] flex items-center justify-center text-[#C59B4B] shadow-2xs">
              <Feather className="w-5 h-5" />
            </div>
            <h3 className="text-2xl font-serif font-bold text-[#0F172A]">
              Our Philosophy
            </h3>
            <p className="text-sm text-[#526071] leading-relaxed">
              {settings.aboutPhilosophy}
            </p>
          </div>

          <div className="bg-[#FAF8F5] rounded-3xl border border-[#E8E2D8] p-8 sm:p-10 xl:p-12 space-y-4 shadow-2xs">
            <div className="w-11 h-11 rounded-xl bg-white border border-[#E8E2D8] flex items-center justify-center text-[#8E7CC3] shadow-2xs">
              <Sparkles className="w-5 h-5" />
            </div>
            <h3 className="text-2xl font-serif font-bold text-[#0F172A]">
              Our Methodological Approach
            </h3>
            <p className="text-sm text-[#526071] leading-relaxed">
              {settings.aboutApproach}
            </p>
          </div>
        </div>

        {/* Client Privacy & Ethical Oath */}
        <div className="bg-white rounded-3xl border border-[#E8E2D8] p-8 sm:p-12 xl:p-14 shadow-sm space-y-6">
          <div className="flex items-center gap-2.5">
            <Lock className="w-6 h-6 text-[#15803D]" />
            <h3 className="text-2xl sm:text-3xl font-serif font-bold text-[#0F172A]">
              Client Privacy &amp; Data Sovereignty
            </h3>
          </div>

          <p className="text-sm text-[#526071] leading-relaxed max-w-4xl">
            {settings.privacyPolicyText}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 border-t border-[#E8E2D8]/60 text-xs sm:text-sm">
            <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E8E2D8]">
              <div className="font-semibold text-[#0F172A] mb-1.5 flex items-center gap-2">
                <EyeOff className="w-4.5 h-4.5 text-[#C59B4B]" />
                <span>Zero Tracking</span>
              </div>
              <p className="text-xs text-[#64748B] leading-relaxed">No telemetry, commercial analytics, or third-party ad pixels.</p>
            </div>

            <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E8E2D8]">
              <div className="font-semibold text-[#0F172A] mb-1.5 flex items-center gap-2">
                <FileCheck className="w-4.5 h-4.5 text-[#15803D]" />
                <span>Consent Withdrawal</span>
              </div>
              <p className="text-xs text-[#64748B] leading-relaxed">Withdraw your consent or request full record purge anytime with one click.</p>
            </div>

            <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E8E2D8]">
              <div className="font-semibold text-[#0F172A] mb-1.5 flex items-center gap-2">
                <ShieldCheck className="w-4.5 h-4.5 text-[#8E7CC3]" />
                <span>Role Partitioning</span>
              </div>
              <p className="text-xs text-[#64748B] leading-relaxed">Only your assigned practitioner can inspect your birth coordinates.</p>
            </div>
          </div>
        </div>

        {/* Preserved Medical Disclaimer Notice Banner */}
        <div className="p-6 sm:p-8 rounded-2xl bg-[#FAF3E3] border border-[#EBDAB5] text-xs sm:text-sm text-[#7A5B20] flex items-start gap-4">
          <HeartPulse className="w-6 h-6 text-[#C59B4B] shrink-0 mt-0.5" />
          <div>
            <span className="font-bold uppercase tracking-wider block text-xs mb-1 font-mono">
              Reflective Spiritual Boundary &amp; Practice Policy
            </span>
            <p className="leading-relaxed">
              {settings.requiredDisclaimer}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
