import React, { useEffect, useRef, useState } from 'react';
import { wakeElapsed, wakeRender, wakeStatusLabel, type WakeResult, type WakeUiState } from '../../src/services/renderWake';
export const renderWakeTimerStyle: React.CSSProperties = {
  fontSize: 14,
  fontVariantNumeric: 'tabular-nums',
  color: 'var(--muted, #475569)',
};
export function RenderWakeControl() {
  const [state, setState] = useState<WakeUiState>('unchecked');
  const [result, setResult] = useState<WakeResult>();
  const [elapsed, setElapsed] = useState(0);
  const [started, setStarted] = useState<number | null>(null);
  const mounted = useRef(true);
  const busy = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (started === null || state !== 'checking') return;
    const timer = setInterval(() => {
      const seconds = wakeElapsed(started, Date.now());
      setElapsed(seconds);
      if (seconds === 30) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [started, state]);
  async function check() {
    if (busy.current) return;
    busy.current = true;
    const start = Date.now();
    setElapsed(0); setStarted(start); setResult(undefined); setState('checking');
    try {
      const health = await wakeRender();
      busy.current = false;
      if (!mounted.current) return;
      setElapsed(wakeElapsed(start, Date.now()));
      setResult(health);
      setState(health === 'online' ? 'online' : health === 'limited' ? 'limited' : 'error');
    } catch {
      busy.current = false;
      if (!mounted.current) return;
      setElapsed(wakeElapsed(start, Date.now()));
      setResult('unavailable');
      setState('error');
    }
  }
  const label = wakeStatusLabel(state, elapsed, result);
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, maxWidth: '100%', color: 'var(--text, #334155)' }}>
    <button type="button" className="quiet" style={{ minHeight: 44, padding: '8px 12px', border: '1px solid currentColor', borderRadius: 10 }} disabled={state === 'checking'} onClick={() => void check()}>
      {state === 'unchecked' ? 'Check Render' : 'Recheck Render'}
    </button>
    <span role="status" aria-live="polite" style={{ fontSize: 12 }}>{label}</span>
    {started !== null && <span aria-label="Health check elapsed time" style={renderWakeTimerStyle}>00:{String(elapsed).padStart(2, '0')}</span>}
  </div>;
}
