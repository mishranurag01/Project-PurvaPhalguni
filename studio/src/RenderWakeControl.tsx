import React, { useEffect, useRef, useState } from 'react';
import { wakeElapsed, wakeRender, wakeStatusLabel, type WakeResult, type WakeUiState } from '../../src/services/renderWake';

export const renderWakeTimerStyle = { fontSize: 14 } as const;

export function RenderWakeControl() {
  const [state, setState] = useState<WakeUiState>('unchecked');
  const [result, setResult] = useState<WakeResult>();
  const [elapsed, setElapsed] = useState(0);
  const [started, setStarted] = useState<number | null>(null);
  const mounted = useRef(true);
  const busy = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (started === null || state !== 'checking') return;
    const timer = window.setInterval(() => setElapsed(wakeElapsed(started, Date.now())), 250);
    return () => window.clearInterval(timer);
  }, [started, state]);

  async function check() {
    if (busy.current) return;
    busy.current = true;
    const start = Date.now();
    setElapsed(0);
    setStarted(start);
    setResult(undefined);
    setState('checking');
    try {
      const health = await wakeRender();
      if (!mounted.current) return;
      setElapsed(wakeElapsed(start, Date.now()));
      setResult(health);
      setState(health === 'online' ? 'online' : health === 'limited' ? 'limited' : 'error');
    } catch {
      if (!mounted.current) return;
      setElapsed(wakeElapsed(start, Date.now()));
      setResult('unavailable');
      setState('error');
    } finally {
      busy.current = false;
    }
  }

  useEffect(() => { void check(); }, []);

  const label = wakeStatusLabel(state, elapsed, result);
  const statusText = state === 'online' ? 'Online'
    : state === 'checking' ? (elapsed >= 30 ? 'Waking' : 'Checking')
    : state === 'limited' ? 'Wait'
    : state === 'error' ? 'Unavailable' : 'Checking';
  const elapsedText = String(Math.floor(elapsed / 60)).padStart(2, '0') + ':' + String(elapsed % 60).padStart(2, '0');

  return (
    <div className={`render-wake-control is-${state}`}>
      <span className="render-status-pill" role="status" aria-live="polite" title={label}>
        <span className="render-status-dot" aria-hidden="true" />
        <span>{statusText}</span>
      </span>
      <button
        type="button"
        className="render-refresh-button"
        aria-label="Recheck Render health"
        title="Recheck Render"
        disabled={state === 'checking'}
        onClick={() => void check()}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0-6.74-2.74L21 16" />
          <path d="M16 16h5v5" />
        </svg>
      </button>
      <span className="render-desktop-status">{state === 'online' ? 'System Online · ' + new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',hour12:false}) : label}</span>
      <button type="button" className="render-desktop-recheck" disabled={state === 'checking'} onClick={() => void check()}>Recheck Render</button>
      {state === 'checking' && (
        <span className="render-wake-message" role="status" aria-live="polite">
          <span>{label}</span><span className="render-wake-elapsed">Waiting {elapsedText}</span>
        </span>
      )}
      {state === 'error' && <span className="render-wake-message is-error" role="status" aria-live="polite">{label}</span>}
      {state === 'limited' && <span className="render-wake-message" role="status" aria-live="polite">{label}</span>}
    </div>
  );
}