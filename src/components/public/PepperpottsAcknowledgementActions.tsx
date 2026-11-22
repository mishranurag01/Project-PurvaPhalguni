import React, { useEffect, useState } from 'react';
import { auth } from '../../services/firebase';

type Status = {
  enabled: boolean;
  status: string;
  eligibility?: string;
  blockers?: string[];
  booking?: { approval: string; payment: string; completion: string };
};

export function pepperpottsPdfEligible(status: Status | null): boolean {
  return status?.enabled === true && status.eligibility === 'ELIGIBLE';
}

export function PepperpottsAcknowledgementActions({ bookingId, refreshKey = 0 }: { bookingId: string; refreshKey?: number }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(true);
  const [requested, setRequested] = useState(false);
  const [requestRevision, setRequestRevision] = useState(0);
  const [busy, setBusy] = useState<'download' | 'print' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!requested) return;
    let active = true;
    setLoading(true);
    setError('');
    const user = auth.currentUser;
    if (!user) {
      setStatus(null);
      setLoading(false);
      setError('Sign in to refresh authoritative booking status.');
      return () => { active = false; };
    }
    void (async () => {
      try {
        const token = await user.getIdToken();
        const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
        const response = await fetch(`${base}/api/bookings/${encodeURIComponent(bookingId)}/pepperpotts/status`, {
          headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error('Authoritative acknowledgement status is unavailable.');
        const value = await response.json() as Status;
        if (!value || typeof value.enabled !== 'boolean' || typeof value.status !== 'string') throw new Error('The server returned an invalid acknowledgement status.');
        if (active) setStatus(value);
      } catch (cause) {
        if (active) { setStatus(null); setError(cause instanceof Error ? cause.message : 'Booking status is unavailable.'); }
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [bookingId, refreshKey, requestRevision, requested]);

  const issue = async (format: 'download' | 'print') => {
    if (busy || !pepperpottsPdfEligible(status)) return;
    const user = auth.currentUser;
    if (!user) { setError('Sign in to retrieve the acknowledgement.'); return; }
    const printWindow = format === 'print' ? window.open('', '_blank') : null;
    if (printWindow) printWindow.opener = null;
    if (format === 'print' && !printWindow) { setError('Allow popups to print the acknowledgement.'); return; }
    setBusy(format);
    setError('');
    try {
      const token = await user.getIdToken();
      const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const response = await fetch(`${base}/api/bookings/${encodeURIComponent(bookingId)}/pepperpotts/issuance`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: '{}', cache: 'no-store', signal: AbortSignal.timeout(20000),
      });
      if (response.status === 429) {
        const wait = Math.max(1, Number(response.headers.get('Retry-After')) || 60);
        throw new Error(`Too many PDF requests. Please try again in ${wait} seconds.`);
      }
      if (!response.ok || response.headers.get('X-Purva-Acknowledgement') !== 'issued-v1' ||
          response.headers.get('Content-Type')?.split(';')[0] !== 'application/pdf')
        throw new Error(response.status === 503 ? 'Acknowledgement issuance is currently disabled or unavailable.' : 'The signed acknowledgement is not available.');
      const url = URL.createObjectURL(await response.blob());
      if (format === 'download') {
        const link = document.createElement('a');
        link.href = url; link.download = 'PurvaPhalguni-service-acknowledgement.pdf';
        document.body.appendChild(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      } else if (printWindow) {
        printWindow.location.replace(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch (cause) {
      printWindow?.close();
      setError(cause instanceof Error ? cause.message : 'Acknowledgement is unavailable.');
    } finally { setBusy(null); }
  };

  return <div className="space-y-2 text-xs">
    {!requested && <button type="button" onClick={() => setRequested(true)} className="min-h-11 rounded-lg border border-[#D9A87B] px-3 py-2">Check acknowledgement eligibility</button>}
    {requested && <button type="button" disabled={loading} onClick={() => setRequestRevision(value => value + 1)} className="min-h-11 rounded-lg border border-[#D9A87B] px-3 py-2 disabled:opacity-50">{loading ? 'Refreshing status…' : 'Refresh acknowledgement status'}</button>}
    {loading && requested && <p role="status">Checking the server’s current eligibility…</p>}
    {status && !pepperpottsPdfEligible(status) && <p role="status">Acknowledgement PDF is not currently eligible or issuance is disabled.</p>}
    {pepperpottsPdfEligible(status) && <div role="group" aria-label="Service acknowledgement actions" className="flex flex-wrap gap-2">
      <button type="button" disabled={busy !== null} onClick={() => void issue('download')} className="min-h-11 rounded-lg border border-[#D9A87B] px-3 py-2 disabled:opacity-50">{busy === 'download' ? 'Preparing PDF…' : 'Download PDF'}</button>
      <button type="button" disabled={busy !== null} onClick={() => void issue('print')} className="min-h-11 rounded-lg border border-[#D9A87B] px-3 py-2 disabled:opacity-50">{busy === 'print' ? 'Preparing print…' : 'Print'}</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
