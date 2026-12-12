import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StudioApiError, studioRequest } from '../../services/studio/studioApi';
import { REFUND_STATUS_LABELS, formatPaise, type RefundStatus } from '../../shared/refunds';

type AdminRefund = {
  id: string;
  bookingId: string;
  publicReference?: string | null;
  serviceName?: string | null;
  amountPaise: number;
  status: RefundStatus;
  reason: string;
  requestedAt: string;
  version: number;
  decisionReason?: string | null;
  providerRefundId?: string | null;
};

const FILTERS: Array<{ value: string; label: string }> = [
  { value: 'requested', label: 'Awaiting review' },
  { value: 'approved', label: 'Approved' },
  { value: 'processing', label: 'Processing' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Declined' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Withdrawn' },
];

/**
 * Administrator refund queue. Approving or declining is recorded with an
 * operation ID so a retried click cannot decide the same request twice, and the
 * amount can only be raised up to what the captured payment still covers.
 */
export function RefundQueuePanel() {
  const [status, setStatus] = useState('requested');
  const [refunds, setRefunds] = useState<AdminRefund[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [providerIds, setProviderIds] = useState<Record<string, string>>({});
  const pending = useRef<{ key: string; path: string; body: Record<string, unknown> } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await studioRequest<{ refunds: AdminRefund[] }>(`refunds?status=${encodeURIComponent(status)}`);
      setRefunds(data.refunds || []);
    } catch (failure) {
      setError(failure instanceof StudioApiError ? failure.message : 'Refund queue unavailable.');
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { void load(); }, [load]);

  const run = async (refund: AdminRefund, action: string, extra: Record<string, unknown> = {}) => {
    if (busy) return;
    const reason = (reasons[refund.id] || '').trim();
    if (reason.length < 5) { setError('Record a reason of at least five characters for this decision.'); return; }
    const key = action + ":" + JSON.stringify(extra);
    const operation = pending.current?.key === key
      ? pending.current
      : {
          key,
          path: `refunds/${encodeURIComponent(refund.id)}/decision`,
          body: { action, version: refund.version, reason, operationId: crypto.randomUUID(), ...extra },
        };
    pending.current = operation;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await studioRequest(operation.path, 'POST', operation.body);
      pending.current = null;
      setNotice('Refund updated.');
      await load();
    } catch (failure) {
      if (failure instanceof StudioApiError && [400, 401, 403, 404, 409].includes(failure.status)) pending.current = null;
      setError(failure instanceof Error ? failure.message : 'The decision was not saved. Retry the saved operation before another.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Refund queue" className="space-y-3 rounded-2xl border border-[#E8E2D8] bg-white p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-serif text-lg font-bold text-[#0F172A]">Refund requests</h3>
          <p className="text-xs text-[#526071]">Money moves only from approved to processing to completed. A completed refund needs the payment provider&apos;s own refund reference.</p>
        </div>
        <label className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
          Status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="mt-1 block min-h-11 w-full rounded-xl border border-[#E8E2D8] bg-white px-3 text-sm font-normal normal-case tracking-normal text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
          >
            {FILTERS.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
          </select>
        </label>
      </div>

      {loading && <p role="status" className="text-xs text-[#526071]">Loading refunds…</p>}
      {error && <p role="alert" className="text-xs text-[#7A2020]">{error}</p>}
      {notice && <p role="status" className="text-xs text-[#1E4634]">{notice}</p>}
      {!loading && refunds.length === 0 && <p className="text-xs text-[#526071]">No refunds in this state.</p>}

      <ul className="space-y-3">
        {refunds.map((refund) => (
          <li key={refund.id} className="rounded-xl border border-[#E8E2D8] p-3 text-xs text-[#526071]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#0F172A]">
                {refund.serviceName || 'Consultation'}{refund.publicReference ? ` · ${refund.publicReference}` : ''}
              </span>
              <span className="tabular-nums font-semibold text-[#0F172A]">{formatPaise(refund.amountPaise)}</span>
            </div>
            <p className="mt-1">{REFUND_STATUS_LABELS[refund.status]} · requested {refund.requestedAt}</p>
            <p className="mt-1 whitespace-pre-wrap">Client reason: {refund.reason}</p>
            {refund.decisionReason && <p className="mt-1">Decision note: {refund.decisionReason}</p>}
            {refund.providerRefundId && <p className="mt-1 font-mono">Provider refund: {refund.providerRefundId}</p>}

            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="block">Decision reason
                <textarea
                  rows={2}
                  maxLength={500}
                  value={reasons[refund.id] || ''}
                  onChange={(event) => setReasons((current) => ({ ...current, [refund.id]: event.target.value }))}
                  className="mt-1 block w-full rounded-lg border border-[#D6CFC2] p-2 text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                />
              </label>
              {refund.status === 'requested' && (
                <label className="block">Approved amount (INR)
                  <input
                    inputMode="decimal"
                    placeholder={(refund.amountPaise / 100).toFixed(2)}
                    value={amounts[refund.id] || ''}
                    onChange={(event) => setAmounts((current) => ({ ...current, [refund.id]: event.target.value }))}
                    className="mt-1 block w-full rounded-lg border border-[#D6CFC2] p-2 text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                  />
                </label>
              )}
              {refund.status === 'processing' && (
                <label className="block">Provider refund reference
                  <input
                    value={providerIds[refund.id] || ''}
                    onChange={(event) => setProviderIds((current) => ({ ...current, [refund.id]: event.target.value }))}
                    className="mt-1 block w-full rounded-lg border border-[#D6CFC2] p-2 font-mono text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                  />
                </label>
              )}
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              {refund.status === 'requested' && (
                <>
                  <button type="button" disabled={busy} onClick={() => {
                    const paise = amounts[refund.id] ? Math.round(Number(amounts[refund.id]) * 100) : undefined;
                    void run(refund, 'approve', paise ? { amountPaise: paise } : {});
                  }} className="min-h-11 rounded-lg bg-[#0F172A] px-3 py-2 font-semibold text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]">Approve</button>
                  <button type="button" disabled={busy} onClick={() => void run(refund, 'reject')} className="min-h-11 rounded-lg border border-[#E8E2D8] px-3 py-2 font-semibold text-[#0F172A] hover:bg-[#FAF3E3] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]">Decline</button>
                </>
              )}
              {refund.status === 'approved' && (
                <>
                  <button type="button" disabled={busy} onClick={() => void run(refund, 'dispatch')} className="min-h-11 rounded-lg border border-[#E8E2D8] px-3 py-2 font-semibold text-[#0F172A] hover:bg-[#FAF3E3] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]">Refund through provider</button>
                  <button type="button" disabled={busy} onClick={() => void run(refund, 'reject')} className="min-h-11 rounded-lg border border-[#E8E2D8] px-3 py-2 font-semibold text-[#0F172A] hover:bg-[#FAF3E3] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]">Decline</button>
                </>
              )}
              {refund.status === 'processing' && (
                <>
                  <button type="button" disabled={busy || !(providerIds[refund.id] || '').trim()} onClick={() => void run(refund, 'complete', { providerRefundId: (providerIds[refund.id] || '').trim() })} className="min-h-11 rounded-lg bg-[#0F172A] px-3 py-2 font-semibold text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]">Record completed refund</button>
                  <button type="button" disabled={busy} onClick={() => void run(refund, 'fail')} className="min-h-11 rounded-lg border border-[#E8E2D8] px-3 py-2 font-semibold text-[#0F172A] hover:bg-[#FAF3E3] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]">Record failure</button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      <button type="button" disabled={busy} onClick={() => void load()} className="text-xs underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]">Reload refund queue</button>
    </section>
  );
}
