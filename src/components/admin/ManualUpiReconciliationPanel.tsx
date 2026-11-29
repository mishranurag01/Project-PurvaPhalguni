import { watchStudioSignal } from '../../services/studio/changeSubscriptions';
import React, { useEffect, useState } from 'react';
import type { BookingSession } from '../../types/practice';
import { StudioApiError, studioRequest } from '../../services/studio/studioApi';

type Claim = { reference:string; amountPaise:number; paymentDate:string; notes:string; status:string; recordedBy:string; recordedAt:string; verificationNotes?:string; reconciledBy?:string; reconciledAt?:string };
type Audit = { id:string; action?:string; actorUid:string; createdAt:string; notes?:string; reason?:string; candidate?:{ reference?:string; amountPaise?:number; paymentDate?:string } };
type Slot = { id:string; practitionerId:string; serviceId:string; startAt:string; endAt:string; timezone:string };

export function ManualUpiReconciliationPanel({booking, offline, onChanged}: {booking:BookingSession; offline:boolean; onChanged:() => Promise<void>}) {
  const [reference,setReference] = useState('');
  const [amount,setAmount] = useState(String(booking.amount));
  const [paymentDate,setPaymentDate] = useState('');
  const [notes,setNotes] = useState('');
  const [claim,setClaim] = useState<Claim|null>(null);
  const [events,setEvents] = useState<Audit[]>([]);
  const [slots,setSlots] = useState<Slot[]>([]);
  const [slotId,setSlotId] = useState('');
  const [practitionerId,setPractitionerId] = useState('');
  const [startAt,setStartAt] = useState('');
  const [endAt,setEndAt] = useState('');
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [pending,setPending] = useState<{path:string;body:Record<string,unknown>}|null>(null);
  const refresh = async () => {
    const [review,availability] = await Promise.all([
      studioRequest<{claim:Claim|null;events:Audit[]}>(`bookings/${booking.id}/payment-review`),
      studioRequest<Slot[]>('slots'),
    ]);
    setClaim(review.claim); setEvents(review.events); setSlots(availability);
  };
  useEffect(() => {
    let active = true;
    let loadingRequest = false;
    setLoading(true);
    const poll = async () => {
      if (!active || loadingRequest || document.visibilityState === 'hidden') return;
      loadingRequest = true;
      try {
        const [review, availability] = await Promise.all([
          studioRequest<{claim:Claim|null;events:Audit[]}>(`bookings/${booking.id}/payment-review`),
          studioRequest<Slot[]>('slots'),
        ]);
        if (active) { setClaim(review.claim); setEvents(review.events); setSlots(availability); }
      } catch (error) { if (active) setError(error instanceof Error ? error.message : 'Payment review unavailable.'); throw error; }
      finally { loadingRequest = false; if (active) setLoading(false); }
    };
    const stop = watchStudioSignal('studioSignals/slots', poll);
    return () => { active = false; stop(); };
  },[booking.id,booking.version]);
  const run = async (path:string,body:Record<string,unknown>) => {
    if (busy) return;
    const operation = pending || {path,body:{...body,operationId:crypto.randomUUID()}};
    setPending(operation); setBusy(true); setError(''); setNotice('');
    try {
      await studioRequest(operation.path,'POST',operation.body);
      setPending(null); setNotice('Saved. Review the payment and booking status below.');
      await onChanged(); await refresh();
    } catch (error) {
      if (error instanceof StudioApiError && [400,401,403,404,409].includes(error.status)) setPending(null);
      setError(error instanceof Error ? error.message : 'Operation uncertain. Retry the saved operation before entering another.');
    } finally { setBusy(false); }
  };
  const disabled = offline || loading || busy || !!pending || !booking.version;
  const freeRequest = booking.amount === 0 && booking.pricingSnapshot?.amount === 0 && booking.pricingSnapshot.source === 'publicCatalog/vision';
  const pendingBooking = booking.status === 'pending_verification';
  const confirmed = booking.status === 'confirmed' && !!booking.slotId;
  const paymentLabel = booking.paymentStatus === 'not_required' ? 'No payment required — free service' : freeRequest ? '₹0 request — free eligibility checked at confirmation' : booking.paymentVerification?.method === 'manual_upi_reconciled' ? 'Manually reconciled against bank statement' : booking.paymentVerification?.method === 'payment_gateway_verified' ? 'Payment gateway verified' : booking.paymentStatus === 'paid' ? 'Legacy paid record — authoritative evidence not established' : 'Payment pending — not reconciled';
  return <section aria-label="Manual UPI reconciliation and appointment confirmation" className="border-t pt-4 space-y-3 text-sm">
    <h3 className="font-bold">Manual UPI reconciliation</h3>
    <p>{paymentLabel}</p>
    <p className="text-xs text-[#607982]">Entered references and client screenshots are claims. Amount mismatches may be recorded for review, but cannot be reconciled as full payment. Payment stays pending until an exact settled credit is matched to the independently imported bank ledger. Online gateway payment is not enabled for manual reconciliation.</p>
    {loading && <p role="status">Loading payment review and availability…</p>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {claim && <dl className="rounded border p-3 text-xs space-y-1">
      <dt>Recorded reference</dt><dd>{claim.reference}</dd><dt>Amount / payment date</dt><dd>₹{(claim.amountPaise/100).toFixed(2)} / {claim.paymentDate}</dd>
      <dt>Claim status</dt><dd>{claim.status}</dd><dt>Recorded by / at</dt><dd>{claim.recordedBy} / {claim.recordedAt}</dd>
      <dt>Notes</dt><dd className="whitespace-pre-wrap">{claim.notes}</dd>
      {claim.reconciledAt && <><dt>Independently reconciled by / at</dt><dd>{claim.reconciledBy} / {claim.reconciledAt}</dd><dt>Verification notes</dt><dd>{claim.verificationNotes}</dd></>}
    </dl>}
    {pendingBooking && booking.paymentStatus === 'pending' && booking.amount > 0 && <fieldset disabled={disabled} className="space-y-2">
      <legend className="font-semibold">Record or correct payment details</legend>
      <label className="block">Bank / UPI reference<input maxLength={64} value={reference} onChange={e=>setReference(e.target.value)} className="block w-full border rounded p-2" /></label>
      <label className="block">Amount (INR)<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} className="block w-full border rounded p-2" /></label>
      <label className="block">Payment date (as shown on bank record)<input type="date" max={new Date().toISOString().slice(0,10)} value={paymentDate} onChange={e=>setPaymentDate(e.target.value)} className="block border rounded p-2" /></label>
      <label className="block">Recording / verification notes<textarea maxLength={1500} value={notes} onChange={e=>setNotes(e.target.value)} className="block w-full border rounded p-2" /></label>
      <button type="button" disabled={!reference || !paymentDate || !notes.trim()} className="border rounded px-3 py-2 disabled:opacity-50" onClick={()=>void run(`bookings/${booking.id}/manual-upi`,{action:'record',version:booking.version,reference,amount,paymentDate,notes})}>Save details — keep payment pending</button>
      <button type="button" disabled={!claim || claim.status !== 'pending' || !notes.trim()} className="border rounded px-3 py-2 ml-2 disabled:opacity-50" onClick={()=>void run(`bookings/${booking.id}/manual-upi`,{action:'reconcile',version:booking.version,notes})}>Reconcile saved details against bank ledger</button>
      <button type="button" disabled={!claim || claim.status !== 'pending' || !notes.trim()} className="border rounded px-3 py-2" onClick={()=>void run(`bookings/${booking.id}/manual-upi`,{action:'reject',version:booking.version,notes})}>Reject reference — keep payment unverified</button>
    </fieldset>}
    <details className="border rounded p-3">
      <summary className="font-semibold cursor-pointer">Publish practitioner availability (UTC)</summary>
      <p className="text-xs my-2">Publish an agreed availability window. Publishing does not reserve or confirm an appointment; conflicts are checked again during confirmation.</p>
      <fieldset disabled={disabled} className="space-y-2">
        <label className="block">Practitioner account ID<input value={practitionerId} onChange={e=>setPractitionerId(e.target.value)} className="block w-full border rounded p-2" /></label>
        <label className="block">Start (UTC)<input type="datetime-local" value={startAt} onChange={e=>setStartAt(e.target.value)} className="block border rounded p-2" /></label>
        <label className="block">End (UTC)<input type="datetime-local" value={endAt} onChange={e=>setEndAt(e.target.value)} className="block border rounded p-2" /></label>
        <button type="button" disabled={!practitionerId || !startAt || !endAt} className="border rounded px-3 py-2" onClick={()=>void run('slots',{practitionerId,serviceId:booking.serviceId,startAt:new Date(startAt+'Z').toISOString(),endAt:new Date(endAt+'Z').toISOString(),timezone:'Etc/UTC'})}>Publish availability for {booking.serviceName}</button>
      </fieldset>
    </details>
    {pendingBooking && <fieldset disabled={disabled} className="space-y-2">
      <legend className="font-semibold">Confirm after eligibility and scheduling checks</legend>
      <label className="block">Published availability<select value={slotId} onChange={e=>setSlotId(e.target.value)} className="block w-full border rounded p-2"><option value="">Select an available window</option>{slots.filter(s=>s.serviceId===booking.serviceId).map(s=><option key={s.id} value={s.id}>{s.startAt} to {s.endAt} — {s.practitionerId} (UTC)</option>)}</select></label>
      <label className="block">Confirmation notes<textarea maxLength={1500} value={notes} onChange={e=>setNotes(e.target.value)} className="block w-full border rounded p-2" /></label>
      <button type="button" disabled={!slotId || !notes.trim() || (!freeRequest && !(booking.paymentStatus === 'paid' && (booking.paymentVerification?.method === 'manual_upi_reconciled' || booking.paymentVerification?.method === 'payment_gateway_verified')))} className="border rounded px-3 py-2 disabled:opacity-50" onClick={()=>void run(`bookings/${booking.id}/confirm`,{version:booking.version,slotId,notes})}>{freeRequest ? 'Validate free eligibility and reserve slot' : 'Validate payment and reserve slot to confirm'}</button>
    </fieldset>}
    {confirmed && <p>Confirmed: {booking.appointmentStartAt} to {booking.appointmentEndAt} ({booking.appointmentTimezone})</p>}
    {pending && <button type="button" disabled={busy || offline} onClick={()=>void run(pending.path,pending.body)} className="underline">Retry saved operation</button>}
    <button type="button" disabled={busy || offline} className="underline" onClick={()=>void refresh().catch(error=>setError(error instanceof Error?error.message:'Refresh failed.'))}>Reload payment review and availability</button>
    <details><summary className="cursor-pointer font-semibold">Booking audit trail ({events.length})</summary><ol className="space-y-2 mt-2">{events.map(event=><li key={event.id} className="border-b pb-2 text-xs"><strong>{event.action || 'request_created'}</strong><p>{event.actorUid} · {event.createdAt}</p><p>{event.notes || event.reason}</p>{event.candidate?.reference && <p>Reference: {event.candidate.reference} · ₹{((event.candidate.amountPaise || 0)/100).toFixed(2)} · {event.candidate.paymentDate}</p>}</li>)}</ol></details>
  </section>;
}
