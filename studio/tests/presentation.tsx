import { AddAffiliateModal } from '../../src/components/admin/AddAffiliateModal';
import { EditAffiliateModal } from '../../src/components/admin/EditAffiliateModal';
import { RemoveAffiliateModal } from '../../src/components/admin/RemoveAffiliateModal';
import { PartnerPayoutModal } from '../../src/components/admin/PartnerPayoutModal';
import { PracticeBroadcastModal } from '../../src/components/admin/PracticeBroadcastModal';
import { DEMO_USERS } from '../../src/services/demoData';
// Development-only visual fixtures: synthetic data, no session or authorization bypass in the app.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Dashboard } from '../../src/components/admin/AdminOverview';
import { AdminPortal } from '../../src/components/admin/AdminPortal';
import { StudioManagementPanel } from '../../src/components/admin/StudioManagementPanel';
import { BookingDetailsDialog } from '../../src/components/admin/BookingDetailsDialog';
import { AccessScreen } from '../src/AuthGate';
import { PracticeStore } from '../../src/services/store';
import type { AdminFeature } from '../../src/shared/adminFeatures';
import type { BookingSession } from '../../src/types/practice';
import '../../src/index.css';
import '../../src/shared/adminFoundation.css';
import '../src/studio.css';
import '../src/editorial.css';
const user = { uid: 'synthetic-visual', name: 'Ananya', email: 'synthetic@example.test' };
const booking: BookingSession = {
 clientId: 'synthetic-client', affiliateId: '', affiliateName: '', clientIntention: 'Synthetic visual fixture', birthDetailsSnapshot: { date: '1990-01-01', time: '12:00', city: 'Synthetic place', latitude: 0, longitude: 0 },
 consentSnapshot: { agreedAt: '2026-11-10T08:30:00Z', version: 'synthetic', disclaimerAcknowledged: true },
 id: 'synthetic-booking', clientName: 'Mira Sharma', clientEmail: 'synthetic-client@example.test',
 serviceName: 'Birth Chart Consultation', serviceCode: 'A', serviceId: 'vision', status: 'pending_verification',
 amount: 1500, currency: 'INR', paymentStatus: 'pending', createdAt: '2026-11-10T08:30:00Z',
 date: '2026-11-12', timeSlot: '10:00', appointmentTimezone: 'Asia/Kolkata', version: 1,
};
function Preview() {
 const params = new URLSearchParams(location.search);
 const view = params.get('view') || 'home';
 const [feature, setFeature] = useState<AdminFeature>((params.get('feature') || 'services') as AdminFeature);
 const [dialog, setDialog] = useState(false);
 if (view === 'denied') return <AccessScreen state={{ phase: 'denied', message: 'This account does not have administrator access.' }} onSignIn={async () => {}} onRetry={() => {}} onSignOut={async () => {}} />;
 return <div className="studio-app preview-app"><div className="studio-main"><main id="studio-content" tabIndex={-1}>
 {view === 'home' ? <Dashboard user={user} feed={{ bookings: params.has('empty') ? [] : [booking], notifications: [], bookingsLoading: params.has('loading'), notificationsLoading: params.has('loading'), bookingsError: params.has('error') ? 'Permission denied' : '', notificationsError: '', cached: false }} />
 : view === 'admin' ? <section className="admin-foundation" aria-label="Unified administration"><h1>Administration</h1><AdminPortal admin={{ id: user.uid, email: user.email, name: user.name, role: 'admin', consentGiven: true }} settings={PracticeStore.getSettings()} onUpdateSettings={async () => {}} onExitPortal={() => {}} shellNavigation={{ feature, onNavigate: setFeature }} /></section>
 : view.startsWith('modal-') ? <section className="admin-foundation"><div className="pp-admin-console"><button onClick={() => setDialog(true)}>Open administration form</button>{dialog && (view === 'modal-add' ? <AddAffiliateModal isOpen onClose={() => setDialog(false)} onAdded={() => {}} />
 : view === 'modal-edit' ? <EditAffiliateModal isOpen affiliate={DEMO_USERS.find(user => user.role === 'affiliate')!} onClose={() => setDialog(false)} onUpdated={() => {}} />
 : view === 'modal-remove' ? <RemoveAffiliateModal isOpen affiliate={DEMO_USERS.find(user => user.role === 'affiliate')!} activeAffiliates={DEMO_USERS.filter(user => user.role === 'affiliate')} onClose={() => setDialog(false)} onRemoved={() => {}} />
 : view === 'modal-payout' ? <PartnerPayoutModal isOpen affiliates={DEMO_USERS.filter(user => user.role === 'affiliate')} onClose={() => setDialog(false)} onPayoutProcessed={() => {}} />
 : <PracticeBroadcastModal isOpen affiliates={DEMO_USERS.filter(user => user.role === 'affiliate')} onClose={() => setDialog(false)} onPublished={() => {}} />)}</div></section>
 : view === 'dialog' ? <section className="admin-foundation"><button onClick={() => setDialog(true)}>Open booking details</button>{dialog && <BookingDetailsDialog onClose={() => setDialog(false)}><div className="panel"><h2>Booking details</h2><button onClick={() => setDialog(false)}>Close</button><p>{booking.clientName}</p></div></BookingDetailsDialog>}</section>
 : <section className="studio-surface"><h1>{view === 'bookings' ? 'Bookings' : 'Messages'}</h1><StudioManagementPanel mode={view === 'bookings' ? 'bookings' : view === 'messages' ? 'messages' : 'all'} contextual /></section>}
 </main></div></div>;
}
createRoot(document.getElementById('root')!).render(<Preview />);
