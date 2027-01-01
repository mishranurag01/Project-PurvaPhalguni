import React from 'react';
import { CalendarDays, Clock3, MapPin, RefreshCw } from 'lucide-react';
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
  const sourceLabel = {
    browser: 'Browser Location',
    ip: 'IP Address',
    manual: 'Manual Selection',
  }[location.source];

  const localClock = localDate ? new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: true }).format(localDate) : localTime;
  const day = localDate && Number.isFinite(localDate.getTime()) ? new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'long' }).format(localDate) : '';
  const dateTitle = localDate && Number.isFinite(localDate.getTime()) ? new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(localDate) : 'Date unavailable';
  const year = localDate && Number.isFinite(localDate.getTime()) ? new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', year: 'numeric' }).format(localDate) : '';
  const panelClass = 'min-w-0 rounded-xl border border-[#E8E2D8]/80 bg-white/80 px-3 py-3 sm:px-5 sm:py-5';
  const labelClass = 'flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B] sm:gap-2 sm:text-[11px] sm:tracking-widest';
  const valueClass = 'mt-2 break-words text-xl font-semibold leading-tight tabular-nums text-[#0F172A] sm:mt-3 sm:text-3xl';
  const valueStyle = { fontFamily: '"Liberation Serif", "Times New Roman", "Nimbus Roman", Georgia, serif' };
  return (
    <section className="mb-4 rounded-2xl border border-[#E8E2D8] bg-[#FAF8F5] p-3 sm:mb-5 sm:p-6" aria-label="Current sky observation">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#7A5B20]">Sidereal observation instruments</p>
          <h2 className="mt-1 font-serif text-xl font-semibold text-[#0F172A] sm:text-3xl">Sky at This Moment</h2>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#E8E2D8] bg-white px-3 py-1.5 text-xs text-[#526071]"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{sourceLabel}</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-5 sm:gap-3 lg:grid-cols-3">
        <div className={panelClass}>
          <p className={labelClass}><Clock3 className="h-4 w-4 text-[#7A5B20]" aria-hidden="true" />Local time</p>
          <p className={valueClass} style={valueStyle}>{localClock}</p>
          <p className="mt-2 text-sm text-[#526071]">{timezoneLabel}</p>
        </div>
        <div className={panelClass}>
          <p className={labelClass}><CalendarDays className="h-4 w-4 text-[#7A5B20]" aria-hidden="true" />Local date</p>
          <p className={valueClass} style={valueStyle}>{dateTitle}</p>
          <p className="mt-2 text-sm text-[#526071]">{day}{year ? ' · ' + year : ''}</p>
        </div>
        <div className={panelClass + ' col-span-2 sm:col-span-2 lg:col-span-1'}>
          <p className={labelClass}><MapPin className="h-4 w-4 text-[#7A5B20]" aria-hidden="true" />Observation location</p>
          <p className={valueClass} style={valueStyle}>{location.place}</p>
          <p className="mt-2 text-sm text-[#526071]">{sourceLabel} · {timezoneLabel}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2 border-t border-[#E8E2D8] pt-3 sm:mt-4 sm:gap-3 sm:pt-4 lg:flex-row lg:items-center lg:justify-between">
        <p className="text-sm text-[#526071]">Observation time and location are used for the current sky calculation.</p>
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:flex lg:shrink-0">
          <button type="button" onClick={onChangeLocation} aria-label="Change observation location" className="inline-flex min-h-10 whitespace-nowrap items-center justify-center gap-1 rounded-xl border border-[#C9B99B] bg-white px-2 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F5EDE0] sm:min-h-11 sm:gap-2 sm:px-4 sm:text-sm"><MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />Change location</button>
          <button type="button" onClick={onRefresh} className="inline-flex min-h-10 whitespace-nowrap items-center justify-center gap-1 rounded-xl bg-[#C59B4B] px-2 py-2 text-xs font-semibold text-[#17110D] hover:bg-[#D9A87B] sm:min-h-11 sm:gap-2 sm:px-4 sm:text-sm"><RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />Refresh chart</button>
        </div>
      </div>
    </section>
  );
};
