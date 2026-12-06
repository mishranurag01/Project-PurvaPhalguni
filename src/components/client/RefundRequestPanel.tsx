import { useCallback, useEffect, useRef, useState } from 'react';
import {
  REFUND_STATUS_DETAIL,
  REFUND_STATUS_LABELS,
  formatPaise,
  type RefundEligibility,
  type RefundSummary,
} from '../../shared/refunds';
import {
  RefundError,
  loadRefundView,
  refundOperationId,
  submitRefundRequest,
  withdrawRefundRequest,
} from '../../services/studio/refunds';

const toneClass = (status: RefundSummary['status']) =>
  status === 'completed'
    ? 'border-[#2F6B4F] text-[#1E4634] bg-[#F1F7F3]'
    : status === 'rejected' || status === 'failed'
      ? 'border-[#9B2C2C] text-[#7A2020] bg-[#FDF3F3]'
      : 'border-[#A87F32] text-[#7C5A1A] bg-[#FAF3E3]';

/**
 * Refund control for one paid booking. Every amount is computed by the server
 * against the captured payment and the published policy; this panel only shows
 * what the server allows and never decides a status.
 */
export function RefundRequestPanel({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [eligibility, setEligibility] = useState<RefundEligibility | null>(null);
  const [refunds, setRefunds] = useState<RefundSummary[]>([]);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const operationId = useRef(refundOperationId());
  const alive = useRef(true);

  // React re-runs this effect on mount in development, so re-arm the flag: a
  // one-way cleanup would drop every response after the simulated remount.
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await loadRefundView(bookingId);
      if (!alive.current) return;
      setEligibility(data.eligibility);
      setRefunds(data.refunds);
      setAmount(((data.eligibility.policyRefundPaise || 0) / 100).toFixed(2));
    } catch (failure) {
      if (alive.current) setError(failure instanceof RefundError ? failure.message : 'Refund status is unavailable.');
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    if (open && !eligibility && !loading) void load();
  }, [open, eligibility, loading, load]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const paise = Math.round(Number(amount) * 100);
    if (!Number.isSafeInteger(paise) || paise <= 0) {
      setError('Enter the amount to refund in rupees.');
      return;
    }
    if (reason.trim().length < 5) {
      setError('Describe the reason in at least five characters.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await submitRefundRequest(bookingId, paise, reason.trim(), operationId.current);
      operationId.current = refundOperationId();
      setReason('');
      setNotice('Refund request sent. An administrator will review it against the refund policy.');
      await load();
    } catch (failure) {
      setError(failure instanceof RefundError ? failure.message : 'The refund request could not be sent.');
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const withdraw = async (refundId: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await withdrawRefundRequest(bookingId, refundId);
      setNotice('Refund request withdrawn. No refund was issued.');
      await load();
    } catch (failure) {
      setError(failure instanceof RefundError ? failure.message : 'The request could not be withdrawn.');
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const openRefund = refunds.find((refund) => ['requested', 'approved', 'processing'].includes(refund.status));

  return (
    <div className="w-full lg:max-w-56">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-[#E8E2D8] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#FAF3E3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
      >
        {open ? 'Hide refund details' : openRefund || refunds.length ? 'View refund status' : 'Request a refund'}
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-[#E8E2D8] bg-white p-4 text-left text-xs text-[#526071]">
          {loading && <p role="status">Checking refund eligibility…</p>}
          {error && <p role="alert" className="text-[#7A2020]">{error}</p>}
          {notice && <p role="status" className="text-[#1E4634]">{notice}</p>}

          {refunds.length > 0 && (
            <ul className="mb-3 space-y-2">
              {refunds.map((refund) => (
                <li key={refund.id} className="rounded-lg border border-[#E8E2D8] p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${toneClass(refund.status)}`}>
                      {refund.status.replace('_', ' ')}
                    </span>
                    <span className="font-semibold tabular-nums text-[#0F172A]">{formatPaise(refund.amountPaise)}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#526071]">{REFUND_STATUS_LABELS[refund.status]}</p>
                  <p className="text-[11px] text-[#526071]">{REFUND_STATUS_DETAIL[refund.status]}</p>
                  {refund.decisionReason && (
                    <p className="mt-1 text-[11px] text-[#0F172A]">Administrator note: {refund.decisionReason}</p>
                  )}
                  {refund.status === 'requested' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void withdraw(refund.id)}
                      className="mt-2 inline-flex min-h-11 items-center rounded-lg border border-[#E8E2D8] bg-white px-3 py-1 font-semibold text-[#0F172A] hover:bg-[#FAF3E3] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                    >
                      Withdraw request
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {eligibility && <p className="mb-2">{eligibility.message}</p>}

          {eligibility?.canRequest && (
            <form onSubmit={submit} className="space-y-2">
              <label className="block font-semibold text-[#0F172A]" htmlFor={`refund-amount-${bookingId}`}>
                Amount (INR)
              </label>
              <input
                id={`refund-amount-${bookingId}`}
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                className="w-full rounded-lg border border-[#D6CFC2] px-3 py-2 text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
              />
              <label className="block font-semibold text-[#0F172A]" htmlFor={`refund-reason-${bookingId}`}>
                Reason
              </label>
              <textarea
                id={`refund-reason-${bookingId}`}
                required
                minLength={5}
                maxLength={500}
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="w-full rounded-lg border border-[#D6CFC2] px-3 py-2 text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#0F172A] px-4 py-2 font-semibold text-white hover:bg-[#1E293B] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
              >
                {busy ? 'Sending…' : 'Submit refund request'}
              </button>
            </form>
          )}

          {eligibility && !eligibility.canRequest && refunds.length === 0 && (
            <p className="mt-1">Write to support if you believe money should be returned.</p>
          )}
        </div>
      )}
    </div>
  );
}
