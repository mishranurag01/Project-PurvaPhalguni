import React, { useState } from 'react';
import { MapPin, X } from 'lucide-react';
import type { LocationResult } from '../../services/locationService';

/**
 * Location Selector
 *
 * Simple location selector - to be completed with full functionality
 */
export const LocationSelector: React.FC<{
  currentLocation: LocationResult | null;
  onLocationChange: (location: LocationResult) => void;
  onClose: () => void;
}> = ({ currentLocation, onLocationChange, onClose }) => {
  const [selectedCity, setSelectedCity] = useState('');

  const POPULAR_CITIES: Record<string, LocationResult> = {
    'New Delhi, India': {
      place: 'New Delhi, India',
      latitude: 28.6139,
      longitude: 77.2090,
      timezone: 5.5,
      source: 'manual' as const,
    },
    'Mumbai, India': {
      place: 'Mumbai, India',
      latitude: 19.0760,
      longitude: 72.8777,
      timezone: 5.5,
      source: 'manual' as const,
    },
    'London, UK': {
      place: 'London, UK',
      latitude: 51.5074,
      longitude: -0.1278,
      timezone: 0,
      source: 'manual' as const,
    },
    'New York, USA': {
      place: 'New York, USA',
      latitude: 40.7128,
      longitude: -74.0060,
      timezone: -5,
      source: 'manual' as const,
    },
  };

  const handleSelectCity = (cityName: string) => {
    const location = POPULAR_CITIES[cityName];
    if (location) {
      onLocationChange(location);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4"
      role="dialog"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-2xl max-w-2xl w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-6 border-b border-[#E8E2D8]">
          <h2 className="text-2xl font-bold text-[#0F172A]">Select Location</h2>
          <button
            onClick={onClose}
            className="text-[#526071] hover:text-[#0F172A] transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6">
          {currentLocation && (
            <div className="mb-6 p-4 bg-[#FAF8F5] rounded-lg border border-[#E8E2D8]">
              <div className="flex items-center gap-3">
                <MapPin className="w-5 h-5 text-[#7A5B20]" />
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">Current Location</p>
                  <p className="text-sm text-[#526071]">{currentLocation.place}</p>
                </div>
              </div>
            </div>
          )}

          <h3 className="text-sm font-semibold text-[#0F172A] mb-3">Popular Cities</h3>
          <div className="grid grid-cols-2 gap-2">
            {Object.keys(POPULAR_CITIES).map((city) => (
              <button
                key={city}
                onClick={() => handleSelectCity(city)}
                className="px-4 py-2 text-sm text-[#0F172A] border border-[#E8E2D8] rounded-lg hover:border-[#C59B4B] hover:bg-[#FAF8F5] transition-colors text-left"
              >
                {city}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};