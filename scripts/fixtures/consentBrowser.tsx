/** Browser-test harness only; never imported by the application. */
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { CookieConsentManager, openCookieSettings } from '../../src/components/common/CookieConsentManager';
import { LocationSelector } from '../../src/components/public/LocationSelector';
export * as consent from '../../src/services/consentManagerService';
export * as chart from '../../src/services/currentSkyChartService';
export * as location from '../../src/services/locationService';
function Harness() {
  const [manual, setManual] = useState(false);
  return <><button onClick={openCookieSettings}>Open cookie settings</button>
    <button onClick={() => setManual(true)}>Choose manual city</button>
    <CookieConsentManager />
    {manual && <LocationSelector currentLocation={null} onClose={() => setManual(false)} onLocationChange={location => { (window as any).syntheticLocation = location; }} />}
  </>;
}
export function mount() { createRoot(document.getElementById('root')!).render(<Harness />); }
