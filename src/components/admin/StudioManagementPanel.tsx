import React, { useEffect, useState } from 'react';
import { subscribeAdminBookings } from '../../services/studio/bookingRepository';
import { subscribeStudioNotifications, type StudioNotification } from '../../services/studio/notificationRepository';
import { DEFAULT_STUDIO_TEMPLATES, renderStudioTemplate, whatsappClickToChat, type StudioTemplateId } from '../../services/studio/messageTemplates';
import type { BookingSession } from '../../types/practice';

export function StudioManagementPanel() {
  const [bookings, setBookings] = useState<BookingSession[]>([]);
  const [notifications, setNotifications] = useState<StudioNotification[]>([]);
  const [bookingError, setBookingError] = useState('');
  const [notificationError, setNotificationError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [templateId, setTemplateId] = useState<StudioTemplateId>('request_received');
  const [customBody, setCustomBody] = useState<string>(DEFAULT_STUDIO_TEMPLATES[0].body);
  useEffect(() => {
    let stopBookings = () => {};
    let stopNotifications = () => {};
    try {
      stopBookings = subscribeAdminBookings(feed => { setBookings(feed.bookings); setBookingError(''); }, error => setBookingError(error.message));
      stopNotifications = subscribeStudioNotifications(setNotifications, error => setNotificationError(error.message));
    } catch (error) { setBookingError(error instanceof Error ? error.message : String(error)); }
    return () => { stopBookings(); stopNotifications(); };
  }, []);
  const booking = bookings.find(item => item.id === selectedId);
  const selected = DEFAULT_STUDIO_TEMPLATES.find(item => item.id === templateId)!;
  const message = booking ? renderStudioTemplate(customBody, {
    name: booking.clientName, service: booking.serviceName, reference: booking.id,
    date: booking.date, time: booking.timeSlot
  }) : '';
  // A phone number is optional in older booking records; never guess one.
  const phone = booking && 'clientPhone' in booking && typeof booking.clientPhone === 'string' ? booking.clientPhone : '';
  const url = phone ? whatsappClickToChat(phone, message) : null;
  return <section className="space-y-5" aria-label="Message Studio and notifications">
    <header><h2 className="text-xl font-bold text-[#183039]">Message Studio</h2><p className="text-xs text-[#607982]">Private administrator workspace. Messages are prepared for manual sending only.</p></header>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="bg-white border rounded-2xl p-5 space-y-3">
        <h3 className="font-bold">Persistent booking inbox</h3>
        {bookingError && <p role="alert" className="text-sm text-red-700">Booking feed unavailable: {bookingError}</p>}
        <label className="block text-sm">Select booking
          <select className="block mt-1 w-full border rounded-lg p-2" value={selectedId} onChange={event => setSelectedId(event.target.value)}>
            <option value="">Choose a booking</option>
            {bookings.map(item => <option key={item.id} value={item.id}>{item.clientName} — {item.serviceName} — {item.status}</option>)}
          </select>
        </label>
        <p className="text-xs text-[#607982]">{bookings.length} Firestore records. Pending requests are not confirmed appointments.</p>
        {booking && <div className="text-sm space-y-1"><p>Reference: {booking.id}</p><p>Payment: {booking.paymentStatus}</p><p>Status: {booking.status}</p></div>}
      </section>
      <section className="bg-white border rounded-2xl p-5 space-y-3">
        <h3 className="font-bold">Notification center</h3>
        {notificationError && <p role="alert" className="text-sm text-red-700">Notification feed unavailable: {notificationError}</p>}
        {notifications.length === 0 && <p className="text-sm text-[#607982]">No notifications recorded yet. Push delivery is not enabled.</p>}
        <ul className="space-y-2">{notifications.map(item => <li key={item.id} className="border-b pb-2 text-sm"><strong>{item.title}</strong><p>{item.body}</p><time className="text-xs text-[#607982]">{item.createdAt}</time></li>)}</ul>
      </section>
    </div>
    <section className="bg-white border rounded-2xl p-5 space-y-3">
      <h3 className="font-bold">Manual WhatsApp template</h3>
      <label className="block text-sm">Template
        <select className="block mt-1 w-full border rounded-lg p-2" value={templateId} onChange={event => {
          const next = DEFAULT_STUDIO_TEMPLATES.find(item => item.id === event.target.value);
          if (next) { setTemplateId(next.id); setCustomBody(next.body); }
        }}>{DEFAULT_STUDIO_TEMPLATES.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
      </label>
      <label className="block text-sm">Edit message
        <textarea className="block mt-1 w-full border rounded-lg p-3 min-h-28" value={customBody} onChange={event => setCustomBody(event.target.value)} />
      </label>
      <p className="text-xs text-[#607982]">Preview for {selected.title}: {message || 'Select a booking to preview.'}</p>
      <button type="button" disabled={!url} onClick={() => { if (url) window.open(url, '_blank', 'noopener,noreferrer'); }} className="rounded-xl bg-[#087e80] px-4 py-2 text-white disabled:opacity-50">Open in WhatsApp for manual sending</button>
      {!url && <p className="text-xs text-[#607982]">A valid recipient phone number in the booking record is required. No message is sent automatically.</p>}
    </section>
  </section>;
}
