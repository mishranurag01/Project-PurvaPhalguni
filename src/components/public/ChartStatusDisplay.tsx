import React from 'react';
import { MapPin, RefreshCw } from 'lucide-react';
import type { LocationResult } from '../../services/locationService';

/**
 * Chart Status Display
 *
 * Displays the "Sky at This Moment" title, location information, and timestamps.
 * Shows local and UTC times, refresh button, and location change option.
 */

interface ChartStatusDisplayProps {
  location: LocationResult;
  timestamp: Date;
  localTime: string;
  utcTime: string;
  onRefresh: () => void;
  onChangeLocation: () => void;
}

export const ChartStatusDisplay: React.FC<ChartStatusDisplayProps> = ({
  location,
  timestamp,
  localTime,
  utcTime,
  onRefresh,
  onChangeLocation,
}) => {
  // LocationResult.timezone is a numeric UTC offset in hours, not an IANA zone.
  const offsetMinutes = Math.round(location.timezone * 60);
  const offsetSign = offsetMinutes < 0 ? '-' : '+';
  const offsetHours = String(Math.floor(Math.abs(offsetMinutes) / 60)).padStart(2, '0');
  const offsetMins = String(Math.abs(offsetMinutes) % 60).padStart(2, '0');
  const timeZone = `UTC${offsetSign}${offsetHours}:${offsetMins}`;
  const localDate = new Date(timestamp.getTime() + offsetMinutes * 60_000);

  const sourceLabel = {
    browser: 'Browser Location',
    ip: 'IP Address',
    manual: 'Manual Selection',
  }[location.source];

  return (
    <div className="bg-[#FAF8F5] rounded-xl p-6 border border-[#E8E2D8] mb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-4 gap-3">
        <h2 className="text-2xl font-bold text-[#0F172A]">
          Sky at This Moment
        </h2>

        {/* Location Display */}
        <div className="flex items-center gap-2 text-sm text-[#526071]">
          <MapPin className="w-4 h-4 text-[#C59B4B]" />
          <span className="font-medium text-[#0F172A]">{location.place}</span>
          <span className="text-xs bg-white px-2 py-1 rounded border border-[#E8E2D8]">
            {sourceLabel}
          </span>
        </div>
      </div>

      {/* Time Display */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        <div className="bg-white rounded-lg p-4 border border-[#E8E2D8]">
          <p className="text-xs text-[#64748B] uppercase tracking-wider mb-1">
            Local Time
          </p>
          <p className="text-lg font-semibold text-[#0F172A]">
            {localTime}
          </p>
          <p className="text-xs text-[#526071] mt-1">
            {timeZone}
          </p>
        </div>

        <div className="bg-white rounded-lg p-4 border border-[#E8E2D8]">
          <p className="text-xs text-[#64748B] uppercase tracking-wider mb-1">
            UTC Time
          </p>
          <p className="text-lg font-semibold text-[#0F172A]">
            {utcTime}
          </p>
          <p className="text-xs text-[#526071] mt-1">
            {new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'long', year: 'numeric' }).format(localDate)}
          </p>
          <p className="text-xs text-[#526071] mt-1">
            {new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'long' }).format(localDate)}
          </p>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row gap-3">
        <button
          onClick={onRefresh}
          className="flex-1 px-4 py-2 bg-[#C59B4B] text-white rounded-lg hover:bg-[#B38A3D] transition-colors flex items-center justify-center gap-2"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Refresh Chart</span>
        </button>
        <button
          onClick={onChangeLocation}
          className="flex-1 px-4 py-2 border border-[#0F172A] text-[#0F172A] rounded-lg hover:bg-white transition-colors flex items-center justify-center gap-2"
        >
          <MapPin className="w-4 h-4" />
          <span>Change Location</span>
        </button>
      </div>

    </div>
  );
};