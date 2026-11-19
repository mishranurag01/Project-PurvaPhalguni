import React from 'react';
import { MapPin, RefreshCw } from 'lucide-react';
import type { LocationResult } from '../../services/locationService';

/**
 * Chart Status Display
 *
 * Displays the "Sky at This Moment" title, location information, and timestamps.
 * Shows the local time, refresh button, and location change option.
 */

interface ChartStatusDisplayProps {
  location: LocationResult;
  timestamp: Date;
  localTime: string;
  onRefresh: () => void;
  onChangeLocation: () => void;
}

export const ChartStatusDisplay: React.FC<ChartStatusDisplayProps> = ({
  location,
  timestamp,
  localTime,
  onRefresh,
  onChangeLocation,
}) => {
  const offset = typeof location.timezone === 'number' && Number.isFinite(location.timezone) && Math.abs(location.timezone) <= 14 ? Math.round(location.timezone * 60) : null;
  const timezoneLabel = offset === null ? 'Unknown timezone' : `UTC${offset < 0 ? '-' : '+'}${String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')}:${String(Math.abs(offset) % 60).padStart(2, '0')}`;
  const localDate = offset === null ? null : new Date(timestamp.getTime() + offset * 60_000);
  const localDateLabel = localDate && Number.isFinite(localDate.getTime()) ? new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'long', year: 'numeric' }).format(localDate) : null;
  const sourceLabel = {
    browser: 'Browser Location',
    ip: 'IP Address',
    manual: 'Manual Selection',
  }[location.source];

  const localClock = localDate ? new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: true }).format(localDate) : localTime;
  return (
    <section className="mb-5 rounded-2xl border border-[#E8E2D8] bg-[#FAF8F5] p-4 sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="font-serif text-2xl font-semibold text-[#0F172A] sm:text-3xl">Sky at This Moment</h2>
        <span className="inline-flex w-fit rounded-md border border-[#E8E2D8] bg-white px-2 py-1 text-[11px] text-[#526071]">{sourceLabel}</span>
      </div>
      <div className="mt-3 flex min-w-0 items-start gap-2 text-sm text-[#0F172A]"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#7A5B20]" aria-hidden="true" /><span className="min-w-0 break-words font-medium">{location.place}</span></div>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[#E8E2D8] bg-white px-4 py-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Local time</span>
        <span className="text-base font-semibold text-[#0F172A]">{localClock}</span>
        <span className="text-xs text-[#526071]">{localDateLabel ?? ''} · {timezoneLabel}</span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:gap-3">
        <button type="button" onClick={onRefresh} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C59B4B] px-3 py-2 text-sm font-semibold text-white hover:bg-[#B38A3D] sm:flex-1"><RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />Refresh chart</button>
        <button type="button" onClick={onChangeLocation} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#0F172A] px-3 py-2 text-sm font-semibold text-[#0F172A] hover:bg-white sm:flex-1"><MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />Change location</button>
      </div>
    </section>
  );
};
