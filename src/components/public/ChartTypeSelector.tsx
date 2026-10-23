import React from 'react';

/**
 * Chart Type Selector
 *
 * Allows switching between D1 (Rashi), D9 (Navamsha), and D6 (Shashthamsha) charts.
 * Visual selector with three options, mobile-friendly, accessible keyboard navigation.
 */

export type ChartType = 'D1' | 'D9' | 'D6';

interface ChartTypeSelectorProps {
  selected: ChartType;
  onChange: (type: ChartType) => void;
  disabled?: boolean;
}

const CHART_OPTIONS: Array<{
  type: ChartType;
  label: string;
  description: string;
}> = [
  {
    type: 'D1',
    label: 'D1 — Rashi',
    description: 'Birth Chart (Main Divisional Chart)',
  },
  {
    type: 'D9',
    label: 'D9 — Navamsha',
    description: 'Spouse & Dharma (9th Harmonic)',
  },
  {
    type: 'D6',
    label: 'D6 — Shashthamsha',
    description: 'Health & Disease (6th Harmonic)',
  },
];

export const ChartTypeSelector: React.FC<ChartTypeSelectorProps> = ({
  selected,
  onChange,
  disabled = false,
}) => {
  return (
    <div
      className="flex flex-col sm:flex-row gap-3 w-full"
      role="group"
      aria-label="Chart type selector"
    >
      {CHART_OPTIONS.map((option) => {
        const isSelected = selected === option.type;

        return (
          <button
            key={option.type}
            onClick={() => !disabled && onChange(option.type)}
            disabled={disabled}
            className={`
              flex-1 px-4 py-3 rounded-lg border-2 transition-all duration-200
              ${
                isSelected
                  ? 'border-[#C59B4B] bg-[#FAF8F5] shadow-sm'
                  : 'border-[#E8E2D8] bg-white hover:border-[#C59B4B]/50 hover:bg-[#FAF8F5]/50'
              }
              ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
              focus:outline-none focus:ring-2 focus:ring-[#C59B4B] focus:ring-offset-2
            `}
            aria-pressed={isSelected}
            aria-label={`${option.label}: ${option.description}`}
          >
            <div className="flex flex-col items-start text-left">
              <span
                className={`
                  font-semibold text-sm sm:text-base mb-1
                  ${isSelected ? 'text-[#C59B4B]' : 'text-[#0F172A]'}
                `}
              >
                {option.label}
              </span>
              <span className="text-xs text-[#526071]">
                {option.description}
              </span>
            </div>

            {/* Selected indicator */}
            {isSelected && (
              <div className="ml-auto self-center">
                <div className="w-2 h-2 rounded-full bg-[#C59B4B]" />
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
};
