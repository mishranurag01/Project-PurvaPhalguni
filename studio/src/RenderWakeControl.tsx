import React, { useEffect, useRef, useState } from 'react';
import { wakeElapsed, wakeRender, type WakeResult } from '../../src/services/renderWake';
export function RenderWakeControl() {
  const [state, setState] = useState<WakeResult | 'idle' | 'connecting'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [started, setStarted] = useState<number | null>(null);
  const mounted = useRef(true);
  const busy = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (started === null) return;
    const timer = setInterval(() => {
      const seconds = wakeElapsed(started, Date.now());
      setElapsed(seconds);
      if (seconds === 30) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [started]);
  async function check() {
    if (busy.current) return;
    busy.current = true;
    setElapsed(0); setStarted(Date.now()); setState('connecting');
    const result = await wakeRender();
    busy.current = false;
    if (mounted.current) setState(result);
  }
  const label = state === 'online' ? 'Online (last check)' : state === 'connecting'
    ? elapsed >= 30 ? 'Still waking' : 'Connecting to server'
    : state === 'limited' ? 'Please wait a few seconds, then recheck' : state === 'timeout'
    ? 'Still waking; request timed out. Recheck manually.' : state === 'unavailable'
    ? 'Connection failed. Retry when ready.' : 'Backend not checked';
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, maxWidth: '100%', color: 'var(--text, #334155)' }}>
    <button type="button" className="quiet" style={{ minHeight: 44, padding: '8px 12px', border: '1px solid currentColor', borderRadius: 10 }} disabled={state === 'connecting'} onClick={() => void check()}>
      {state === 'idle' ? 'Wake Render' : 'Recheck Render'}
    </button>
    <span role="status" style={{ fontSize: 12 }}>{label}</span>
    {state !== 'idle' && <span aria-label="Wake elapsed time" style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--muted, #475569)' }}>00:{String(elapsed).padStart(2, '0')}</span>}
  </div>;
}
