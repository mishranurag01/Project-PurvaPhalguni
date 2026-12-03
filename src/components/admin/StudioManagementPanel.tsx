import { ContextTabs } from "./ContextTabs";
import { WorkspaceState } from "./WorkspaceState";
import { useId } from "react";
import { watchStudioSignal } from '../../services/studio/changeSubscriptions';
import { NotificationControls } from './NotificationControls';
import { ManualUpiReconciliationPanel } from './ManualUpiReconciliationPanel';
import { submitServiceDecision } from '../../services/studio/serviceAcceptance';
import React, { useEffect, useState, useRef } from 'react';
import { loadAdminBooking, subscribeAdminBookings } from '../../services/studio/bookingRepository';
import { subscribeStudioNotifications, type StudioNotification } from '../../services/studio/notificationRepository';
import { DEFAULT_STUDIO_TEMPLATES, renderStudioTemplate, whatsappClickToChat, type StudioTemplateId } from '../../services/studio/messageTemplates';
import { auth } from '../../services/firebase';
import { studioRequest, StudioApiError, type SavedTemplate } from '../../services/studio/studioApi';
import type { BookingSession } from '../../types/practice';

interface StudioManagementPanelProps {
  mode?: 'all'|'bookings'|'messages'|'notifications';
  contextual?: boolean;
  initialBookingId?: string;
  onBookingOpen?: (id:string)=>void;
}
export function StudioManagementPanel({mode='all',initialBookingId='',onBookingOpen,contextual=false}:StudioManagementPanelProps={}) {
  const hasContextTabs = mode === 'all' && contextual;
  const tabsId = useId();
  const [activePanel, setActivePanel] = useState('bookings');
  const [linkedBooking,setLinkedBooking] = useState<BookingSession|null>(null);
  const [notificationsCached, setNotificationsCached] = useState(false);
  const [cached, setCached] = useState(false);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState('');
  const [pendingAction, setPendingAction] = useState<{bookingId: string; action: string; version: number; reason: string; operationId: string} | null>(null);
  const [pendingServiceDecision, setPendingServiceDecision] = useState<{ bookingId: string; decision: 'accept'|'decline'; version: number; reason: string; operationId: string } | null>(null);
  const [serviceDecisionBusy, setServiceDecisionBusy] = useState(false);
  const [serviceDecisionError, setServiceDecisionError] = useState('');
  const [templates, setTemplates] = useState<SavedTemplate[]>([]);
  const [templateError, setTemplateError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [bookings, setBookings] = useState<BookingSession[]>([]);
  const [notifications, setNotifications] = useState<StudioNotification[]>([]);
  const [bookingError, setBookingError] = useState('');
  const [notificationError, setNotificationError] = useState('');
  const [selectedId, setSelectedId] = useState(initialBookingId);
  const [templateId, setTemplateId] = useState<StudioTemplateId>('request_received');
  const [customBody, setCustomBody] = useState<string>(DEFAULT_STUDIO_TEMPLATES[0].body);
  const templateDirty = useRef(false);
  const templateVersion = useRef<number | undefined>(undefined);
  const templateGeneration = useRef(0);
  useEffect(() => {
    if (mode !== 'all' && mode !== 'messages') return;
    let active = true, loading = false;
    const refresh = async () => {
      if (!active || loading || document.visibilityState === 'hidden') return;
      loading = true;
      const generation = templateGeneration.current;
      try {
        const items = await studioRequest<SavedTemplate[]>('templates');
        if (!active || generation !== templateGeneration.current) return;
        setTemplates(items);
        const selected = items.find(item => item.id === templateId);
        if (selected && !templateDirty.current) { setCustomBody(selected.body); templateVersion.current = selected.version; }
        setTemplateError('');
      } catch (error) { if (active) setTemplateError(error instanceof Error ? error.message : 'Templates unavailable.'); throw error; }
      finally { loading = false; }
    };
    const stop = watchStudioSignal('studioSignals/templates', refresh);
    return () => { active = false; stop(); };
  }, [mode, templateId]);
  useEffect(() => {
    let stopBookings = () => {};
    let stopNotifications = () => {};
    try {
      if(mode!=='notifications')stopBookings = subscribeAdminBookings(feed => { setLoading(false); setCached(feed.cached); setBookings(feed.bookings); setBookingError(''); }, error => { setLoading(false); setBookings([]); setBookingError('Check sign-in, administrator permissions and network connection.'); });
      if(mode==='all'||mode==='notifications')stopNotifications = subscribeStudioNotifications(items => { setNotifications(items); setNotificationsLoading(false); }, error => { setNotificationsLoading(false); setNotifications([]); setNotificationError('Check sign-in, administrator permissions and network connection.'); }, setNotificationsCached);
    } catch (error) { setLoading(false); setNotificationsLoading(false); setBookingError(error instanceof Error ? error.message : String(error)); }
    return () => { stopBookings(); stopNotifications(); };
  }, []);
  useEffect(()=>{
    if(!initialBookingId)return;
    let active=true;setSelectedId(initialBookingId);
    void loadAdminBooking(initialBookingId).then(booking=>{if(active){setLinkedBooking(booking);setBookingError('');}}).catch(()=>{if(active)setBookingError('The referenced booking is unavailable. Check connection and administrator permissions.');});
    return()=>{active=false;};
  },[initialBookingId]);
  const manage = async (action: string) => {
    let operation = pendingAction;
    if (!operation) {
      if (!booking?.version) return;
      operation = { bookingId: booking.id, action, version: booking.version, reason, operationId: crypto.randomUUID() };
    }
    setPendingAction(operation); setBusy(true); setActionError('');
    try {
      await studioRequest(`bookings/${encodeURIComponent(operation.bookingId)}/actions`, 'POST', { action: operation.action, version: operation.version, reason: operation.reason, operationId: operation.operationId });
      setPendingAction(null); setReason(''); setNotice('Booking action saved.');
      if (linkedBooking?.id === operation.bookingId) {
        void loadAdminBooking(operation.bookingId).then(setLinkedBooking).catch(() => setBookingError('Action saved; reconnect to refresh the linked booking.'));
      }
    } catch (error) {
      if (error instanceof StudioApiError && [400,401,403,404,409].includes(error.status)) setPendingAction(null);
      setActionError(error instanceof Error ? error.message : 'Booking action failed. Retry the saved action before changing details.');
    }
    finally { setBusy(false); }
  };
  const visible = bookings.filter(item => (!status || item.status === status) && `${item.id} ${item.clientName} ${item.clientEmail} ${item.serviceName}`.toLowerCase().includes(search.toLowerCase()));
  const booking = bookings.find(item => item.id === selectedId) || (linkedBooking?.id===selectedId?linkedBooking:undefined);
  const selected = DEFAULT_STUDIO_TEMPLATES.find(item => item.id === templateId)!;
  const message = booking ? renderStudioTemplate(customBody, {
    name: booking.clientName, service: booking.serviceName, reference: booking.id,
    date: booking.date, time: `${booking.timeSlot} ${booking.appointmentTimezone || '(timezone not recorded)'}`
  }) : '';
  // A phone number is optional in older booking records; never guess one.
  const phone = booking && 'clientPhone' in booking && typeof booking.clientPhone === 'string' ? booking.clientPhone : '';
  const contactConsent = booking && 'whatsappConsent' in booking && booking.whatsappConsent === true;
  const messageEligible = templateId === 'request_received' ? booking?.status === 'pending_verification' : templateId === 'appointment_cancelled' ? booking?.status === 'cancelled' : booking?.status === 'confirmed' && ((booking.paymentStatus === 'paid' && (booking.paymentVerification?.method === 'manual_upi_reconciled' || booking.paymentVerification?.method === 'payment_gateway_verified')) || (booking.paymentStatus === 'not_required' && booking.confirmationBasis?.kind === 'free_enabled_service')) && !!booking.slotId && !!booking.appointmentStartAt;
  const pendingServiceReviews = bookings.filter(item => item.status !== 'cancelled' && !item.serviceAcceptance?.status).length;
  const decideService = async (decision?: 'accept'|'decline') => {
    if (serviceDecisionBusy || cached) return;
    const action = pendingServiceDecision || (decision && booking?.version ? {
      bookingId: booking.id, decision, version: booking.version, reason, operationId: crypto.randomUUID(),
    } : null);
    if (!action || !action.reason.trim()) return;
    setPendingServiceDecision(action); setServiceDecisionBusy(true); setServiceDecisionError('');
    try {
      await submitServiceDecision(action);
      const latest = await loadAdminBooking(action.bookingId);
      setLinkedBooking(latest); setBookings(items => items.map(item => item.id === latest.id ? latest : item));
      setPendingServiceDecision(null);
    } catch (error) { setServiceDecisionError(error instanceof Error ? error.message : 'Service decision could not be saved.'); }
    finally { setServiceDecisionBusy(false); }
  };
  const url = phone && contactConsent && messageEligible && !/{{[^}]+}}/.test(message) ? whatsappClickToChat(phone, message) : null;
  return <section className="studio-management space-y-5" aria-label="Message Studio and notifications">
    {mode==='all' && !contextual && <header><h2 className="text-xl font-bold text-[#183039]">Message Studio</h2><p className="text-xs text-[#607982]">Private administrator workspace. Messages are prepared for manual sending only.</p></header>}
    {hasContextTabs && <ContextTabs id={tabsId} label="Communication studio sections" tabs={[{ id: 'bookings', label: 'Booking desk' }, { id: 'messages', label: 'Compose & templates' }, { id: 'notifications', label: 'Notifications' }]} active={activePanel} onSelect={setActivePanel} />}
    <div className={mode === 'all' && !contextual ? "grid gap-4 lg:grid-cols-2" : "management-grid"}>
      {mode!=='notifications' && <section className="booking-desk bg-white border rounded-2xl p-5 space-y-3" hidden={hasContextTabs && activePanel === 'notifications'}>
        <header className="panel-heading"><div><p className="eyebrow">{mode === 'messages' || (hasContextTabs && activePanel === 'messages') ? 'Message context' : 'Booking desk'}</p><h3 className="font-bold">Persistent booking inbox</h3><p role="status" className="text-xs">Pending service review: {pendingServiceReviews}</p></div></header>
        {bookingError && <p role="alert" className="text-sm text-red-700">Booking feed unavailable: {bookingError}</p>}
        {cached && <p role="status">Offline or synchronizing: showing cached records. Changes require the backend.</p>}
        {loading && <WorkspaceState kind="loading" title="Loading bookings…">Retrieving the latest authorized records.</WorkspaceState>}
        {!loading && !bookingError && bookings.length === 0 && <WorkspaceState title="No persistent bookings recorded.">New requests will appear here when they arrive.</WorkspaceState>}
        {!loading && !bookingError && bookings.length > 0 && visible.length === 0 && <WorkspaceState title="No matching bookings">Try another search or choose a different status.</WorkspaceState>}
        <div className="booking-filters"><label className="block text-sm">Search bookings<input className="block border rounded p-2 w-full" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label className="block text-sm">Status filter<select className="block border rounded p-2" value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{['pending_verification', 'confirmed', 'rescheduled', 'completed', 'cancelled'].map(value => <option key={value}>{value}</option>)}</select></label>
        </div><label className="block text-sm">Select booking
          <select className="block mt-1 w-full border rounded-lg p-2" value={selectedId} onChange={event => setSelectedId(event.target.value)}>
            <option value="">Choose a booking</option>
            {(booking && !visible.some(item => item.id === booking.id) ? [booking, ...visible] : visible).map(item => <option key={item.id} value={item.id}>{item.clientName} — {item.serviceName} — {item.status}</option>)}
          </select>
        </label>
        <p className="text-xs text-[#607982]">Latest {bookings.length} Firestore records (up to 100). Pending requests are not confirmed appointments.</p>
        <div id={hasContextTabs ? `${tabsId}-panel-bookings` : undefined} role={hasContextTabs ? 'tabpanel' : undefined} aria-labelledby={hasContextTabs ? `${tabsId}-tab-bookings` : undefined} tabIndex={hasContextTabs ? 0 : undefined} hidden={hasContextTabs && activePanel !== 'bookings'}>
        {!booking && mode !== 'messages' && <WorkspaceState title="Choose a booking">Select a request above to review its record, payment evidence and appointment options.</WorkspaceState>}
        {booking && mode!=='messages' && <div className="text-sm space-y-1"><p>Reference: {booking.id}</p><p>Client: {booking.clientName} — {booking.clientEmail}</p><p>Phone: {phone || 'Not recorded'}</p><p>Amount: {'currency' in booking && booking.currency === 'INR' ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(booking.amount) : 'Currency not verified — review legacy record'}</p><p>Submitted: {booking.createdAt}</p><p>Requested: {booking.date} {booking.timeSlot} {booking.appointmentTimezone || '(timezone not recorded)'}</p><p>Preference: {booking.practitionerPreference || 'Not recorded'}</p><p>Practitioner: {booking.affiliateName || 'Unassigned'}</p><p>Consent: {booking.consentSnapshot?.version || 'Not recorded'} {booking.consentSnapshot?.agreedAt}</p><p>Payment record: {booking.paymentStatus}</p><p>Status: {booking.status}</p></div>}
        {booking && mode!=='messages' && <div className="space-y-2 text-sm">
          <p>Service approval is separate from payment verification and appointment completion.</p>
          {booking.serviceAcceptance?.status ? <p>Decision: {booking.serviceAcceptance.status} by {booking.serviceAcceptance.actorUid} at {booking.serviceAcceptance.decidedAt}</p> : <p>Decision: Pending review</p>}
          {!booking.serviceAcceptance?.status && booking.status !== 'cancelled' && <div className="flex flex-wrap gap-2">
            <button type="button" disabled={cached || serviceDecisionBusy || !!pendingServiceDecision || !reason.trim() || !booking.version} className="min-h-11 border rounded px-3 py-2 disabled:opacity-50" onClick={() => void decideService('accept')}>{serviceDecisionBusy && pendingServiceDecision?.decision === 'accept' ? 'Saving…' : 'Approve service'}</button>
            <button type="button" disabled={cached || serviceDecisionBusy || !!pendingServiceDecision || !reason.trim() || !booking.version} className="min-h-11 border rounded px-3 py-2 disabled:opacity-50" onClick={() => void decideService('decline')}>{serviceDecisionBusy && pendingServiceDecision?.decision === 'decline' ? 'Saving…' : 'Decline service'}</button>
          </div>}
          {pendingServiceDecision && !serviceDecisionBusy && <button type="button" className="underline" onClick={() => void decideService()}>Retry saved {pendingServiceDecision.decision} for {pendingServiceDecision.bookingId}</button>}
          {serviceDecisionError && <p role="alert">{serviceDecisionError}</p>}
        </div>}
        {booking && mode!=='messages' && <div hidden={hasContextTabs && activePanel !== 'bookings'}><ManualUpiReconciliationPanel key={booking.id} booking={booking} offline={cached} onChanged={async () => { const latest = await loadAdminBooking(booking.id); setLinkedBooking(latest); setBookings(items => items.map(item => item.id === latest.id ? latest : item)); }} /></div>}
        {booking && mode!=='messages' && <div className="space-y-2 text-sm">
          <p>Use the reconciliation workflow below for payment evidence and scheduling. A review or cancellation action never verifies payment.</p>
          <label className="block">Review / cancellation reason<textarea maxLength={500} value={reason} disabled={busy || !!pendingAction} onChange={event => setReason(event.target.value)} className="block w-full border rounded p-2" /></label>
          {['review', 'cancel'].map(action => <button key={action} type="button" className="border rounded px-3 py-2 mr-2 disabled:opacity-50" disabled={busy || cached || !reason.trim() || !booking.version || booking.status !== 'pending_verification' || !!pendingAction} onClick={() => void manage(action)}>{action === 'review' ? 'Record review' : 'Cancel pending request'}</button>)}
          {pendingAction && <button type="button" disabled={busy || cached} className="underline" onClick={() => void manage(pendingAction.action)}>Retry saved action ({pendingAction.action})</button>}
          {actionError && <p role="alert">{actionError}</p>}
          {!booking.version && <p>Legacy record: management requires a reviewed migration.</p>}
        </div>}
        </div>
      </section>}
      {(mode==='all'||mode==='notifications') && <section hidden={hasContextTabs && activePanel !== 'notifications'} id={hasContextTabs ? `${tabsId}-panel-notifications` : undefined} role={hasContextTabs ? 'tabpanel' : undefined} aria-labelledby={hasContextTabs ? `${tabsId}-tab-notifications` : undefined} tabIndex={hasContextTabs ? 0 : undefined} className="bg-white border rounded-2xl p-5 space-y-3">
        <h3 className="font-bold">Notification center</h3>
        <NotificationControls />
        {notificationError && <p role="alert" className="text-sm text-red-700">Notification feed unavailable: {notificationError}</p>}
        {notificationsCached && <p role="status">Offline or synchronizing: notification receipts require a backend connection.</p>}
        {notificationsLoading && <WorkspaceState kind="loading" title="Loading notifications…">Checking the latest practice alerts.</WorkspaceState>}
        {!notificationsLoading && !notificationError && notifications.length === 0 && <WorkspaceState title="No notifications recorded yet.">You are up to date with the loaded inbox.</WorkspaceState>}
        <ul className="space-y-2">{notifications.map(item => <li key={item.id} className="border-b pb-2 text-sm"><button type="button" className="underline font-bold" onClick={async () => {
          if (!item.bookingId) return;
          if(onBookingOpen){onBookingOpen(item.bookingId);return;}
          if (hasContextTabs) setActivePanel('bookings');
          setSelectedId(item.bookingId);
          if (!bookings.some(booking => booking.id === item.bookingId)) {
            try { const booking = await loadAdminBooking(item.bookingId); setBookings(items => [...items.filter(item => item.id !== booking.id), booking]); }
            catch { setBookingError('The referenced booking could not be loaded. Check permissions and connection.'); }
          }
        }}>{item.title}</button><span> — {item.readBy?.includes(auth.currentUser?.uid || '') ? 'Read' : 'Unread'}</span><button type="button" disabled={busy || notificationsCached} className="block underline" onClick={async () => {
          setBusy(true); setNotificationError('');
          try { await studioRequest(`notifications/${encodeURIComponent(item.id)}/read`, 'PATCH', { read: !item.readBy?.includes(auth.currentUser?.uid || '') }); }
          catch (error) { setNotificationError(error instanceof Error ? error.message : 'Read receipt failed.'); }
          finally { setBusy(false); }
        }}>Toggle read status</button><p>{item.body}</p><time className="text-xs text-[#607982]">{item.createdAt}</time></li>)}</ul>
      </section>}
    </div>
    {(mode==='all'||mode==='messages') && <section hidden={hasContextTabs && activePanel !== 'messages'} id={hasContextTabs ? `${tabsId}-panel-messages` : undefined} role={hasContextTabs ? 'tabpanel' : undefined} aria-labelledby={hasContextTabs ? `${tabsId}-tab-messages` : undefined} tabIndex={hasContextTabs ? 0 : undefined} className="bg-white border rounded-2xl p-5 space-y-3">
      <h3 className="font-bold">Manual WhatsApp template</h3>
      <label className="block text-sm">Template
        <select disabled={busy} className="block mt-1 w-full border rounded-lg p-2" value={templateId} onChange={event => {
          const next = (templates.length ? templates : DEFAULT_STUDIO_TEMPLATES).find(item => item.id === event.target.value);
          if (next) { templateGeneration.current++; templateDirty.current = false; templateVersion.current = templates.find(item => item.id === next.id)?.version; setTemplateId(next.id); setCustomBody(next.body); }
        }}>{DEFAULT_STUDIO_TEMPLATES.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
      </label>
      <label className="block text-sm">Edit message
        <textarea maxLength={3000} className="block mt-1 w-full border rounded-lg p-3 min-h-28" disabled={busy} value={customBody} onChange={event => { templateDirty.current = true; setCustomBody(event.target.value); }} />
      </label>
      {templateError && <p role="alert">{templateError}</p>}
      <button type="button" disabled={busy || templates.length === 0} className="border rounded px-4 py-2 disabled:opacity-50" onClick={async () => {
        const current = templates.find(item => item.id === templateId);
        if (!current) return;
        if (templateVersion.current === undefined) { setTemplateError('Reload saved templates before publishing this draft.'); return; }
        templateGeneration.current++;
        setBusy(true); setNotice('');
        try {
          const saved = await studioRequest<{version: number}>(`templates/${templateId}`, 'PUT', { body: customBody, version: templateVersion.current });
          setTemplates(items => items.map(item => item.id === templateId ? { ...item, body: customBody, version: saved.version } : item));
          templateGeneration.current++; templateDirty.current = false; templateVersion.current = saved.version;
          setTemplateError(''); setNotice('Template saved.');
        } catch (error) { setTemplateError(error instanceof Error ? error.message : 'Save failed.'); }
        finally { setBusy(false); }
      }}>Save template</button>
      <button type="button" disabled={busy} className="underline ml-3" onClick={async () => {
        setBusy(true);
        try { const items = await studioRequest<SavedTemplate[]>('templates'); setTemplates(items); const selected = items.find(item => item.id === templateId)!; setCustomBody(selected.body); templateGeneration.current++; templateDirty.current = false; templateVersion.current = selected.version; setTemplateError(''); }
        catch (error) { setTemplateError(error instanceof Error ? error.message : 'Reload failed.'); }
        finally { setBusy(false); }
      }}>Reload saved templates</button>
      {notice && <p role="status">{notice}</p>}
      <p className="text-xs text-[#607982]">{templates.find(item => item.id === templateId)?.version === 0 ? 'Built-in default; no saved template yet.' : templates.length ? 'Saved template loaded.' : 'Built-in defaults only; saved templates unavailable.'}</p>
      <p className="text-xs text-[#607982]">Template edits persist only after Save. Saved templates refresh automatically; in-progress drafts retain their original revision. Unknown placeholders stay visible.</p>
      <p className="text-xs text-[#607982]">Preview for {selected.title}: {message || 'Select a booking to preview.'}</p>
      <button type="button" disabled={!url} onClick={() => { if (url) window.open(url, '_blank', 'noopener,noreferrer'); }} className="rounded-xl bg-[#087e80] px-4 py-2 text-white disabled:opacity-50">Open in WhatsApp for manual sending</button>
      {!url && <p className="text-xs text-[#607982]">An international phone number starting with + and explicit WhatsApp contact consent in the booking record are required. The template must match the booking state and contain no unresolved placeholders. No message is sent automatically.</p>}
    </section>}
  </section>;
}
