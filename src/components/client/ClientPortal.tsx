import { appHref } from '../../shared/appNavigation';
import { ServicePrice } from '../public/ServicePrice';
import { formatServiceINR, servicePriceDisplay } from '../../utils/servicePricing';
import { BookingDocumentActions } from '../public/BookingDocumentActions';
import { RefundRequestPanel } from './RefundRequestPanel';
import { PersistentMessages } from '../common/PersistentMessages';
import { loadClientProfile, saveClientProfile } from '../../services/studio/clientProfile';
import { saveClientConsent, subscribeClientConsent } from '../../services/studio/clientConsent';
import { refreshClientBookings, subscribeClientBookings } from '../../services/studio/bookingRepository';
import { loadCustomerPayment } from '../../services/studio/customerPayments';
import type { BookingPaymentView } from '../../shared/bookingPayment';
import {
  bookingPaymentView,
  bookingPhase,
  bookingPhaseLabel,
  dashboardToday,
  filterBookings,
  paymentStatusPresentation,
  summarizeBookings,
  type BookingPhase,
  type BookingSort,
} from '../../shared/dashboardPresentation';
import React, { useState, useEffect } from 'react';
import { UserProfile, BookingSession, ReadingSummary, DirectMessage, WebsiteSettings, ServicePlan } from '../../types/practice';
import { PracticeStore } from '../../services/store';
import { ConsultationRecordsService } from '../../services/consultationRecordsService';
import { MagneticButton } from '../MagneticButton';
import {
  Calendar,
  User,
  MessageSquare,
  FileText,
  Shield,
  Sparkles,
  Send,
  Download,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  XCircle,
  LogOut,
  MapPin,
  HeartPulse,
  Radio
} from 'lucide-react';
import { soundSynth } from '../../utils/soundAmbience';
import { NotAuthenticated } from '../common/NotAuthenticated';

interface ClientPortalProps {
  client: UserProfile;
  settings: WebsiteSettings;
  onExitPortal: () => void;
  onBookSession: (profile: UserProfile) => void;
  reducedMotion?: boolean;
}

export const ClientPortal: React.FC<ClientPortalProps> = ({
  client: initialClient,
  settings,
  onExitPortal,
  onBookSession,
  reducedMotion = false
}) => {
  if (!initialClient) {
    return (
      <NotAuthenticated
        requiredPortalName="Client Sanctuary"
        onSignIn={onExitPortal}
        onReturnHome={onExitPortal}
      />
    );
  }

  const [activeTab, setActiveTab] = useState<'dashboard' | 'profile' | 'bookings' | 'messages' | 'summaries' | 'consent'>('dashboard');
  const [client, setClient] = useState<UserProfile>(initialClient);
  const [bookingFeedState, setBookingFeedState] = useState('Loading consultation requests…');
  const [bookings, setBookings] = useState<BookingSession[]>([]);
  const [bookingRefreshBusy, setBookingRefreshBusy] = useState(false);
  const [bookingRefreshKey, setBookingRefreshKey] = useState(0);
  const [summaries, setSummaries] = useState<ReadingSummary[]>([]);
  const [summaryError, setSummaryError] = useState('');
  const [services, setServices] = useState<ServicePlan[]>(() => PracticeStore.getServices());
  const [rateUpdateBanner, setRateUpdateBanner] = useState<string | null>(null);

  // Editable Profile State
  const [name, setName] = useState(client.name);
  const [phone, setPhone] = useState(client.phone || '');
  const [birthDate, setBirthDate] = useState(client.birthDate || '');
  const [birthTime, setBirthTime] = useState(client.birthTime || '');
  const [birthCity, setBirthCity] = useState(client.birthCity || '');
  const [primaryIntention, setPrimaryIntention] = useState(client.primaryIntention || '');
  const [profileSavedMsg, setProfileSavedMsg] = useState(false);
  const [profileBusy, setProfileBusy] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [profileLoaded, setProfileLoaded] = useState(false);

  // Consent & Privacy state
  const [consentBusy,setConsentBusy] = useState(false);
  const [consentError,setConsentError] = useState('');
  const [consentCached,setConsentCached] = useState(true);
  const [consentActive, setConsentActive] = useState(client.consentGiven && !client.consentWithdrawn);
  useEffect(() => {
    let active = true;
    setProfileBusy(true); setProfileLoaded(false); setProfileError('');
    loadClientProfile().then(profile => {
      if (!active) return;
      setClient(previous => ({ ...previous, ...profile }));
      setName(profile.name); setPhone(profile.phone); setBirthDate(profile.birthDate);
      setBirthTime(profile.birthTime); setBirthCity(profile.birthCity); setPrimaryIntention(profile.primaryIntention);
      setProfileLoaded(true);
    }).catch(() => { if (active) setProfileError('Profile could not be loaded. Check sign-in and connection, then reload.'); })
      .finally(() => { if (active) setProfileBusy(false); });
    return () => { active = false; };
  }, [client.id]);

  useEffect(()=>{
    try { return subscribeClientConsent(client.id,(active,cached)=>{setConsentActive(active);setClient(previous=>({...previous,consentGiven:active,consentWithdrawn:!active}));setConsentCached(cached);setConsentError('');},()=>setConsentError('Consent could not be loaded. Check sign-in and connection.')); }
    catch { setConsentError('Sign in to manage persisted consent.'); }
  },[client.id]);

  const assignedAffiliate =
    PracticeStore.getUsers().find((u) => u.id === client.assignedAffiliateId && u.role === 'affiliate');

  useEffect(() => {
    // Load fresh data

    let summariesActive = true;
    setSummaries([]); setSummaryError('');
    ConsultationRecordsService.ownSummaries()
      .then(records => { if (summariesActive) setSummaries(records); })
      .catch(() => { if (summariesActive) setSummaryError('Shared summaries are unavailable. Check sign-in and connection.'); });
    setBookings([]);
    setServices(PracticeStore.getServices());

    // Register event listener for real-time SERVICES_UPDATED events
    const unsubServices = PracticeStore.addEventListener('SERVICES_UPDATED', (e) => {
      const freshServices = PracticeStore.getServices();
      setServices(freshServices);
      const updatedSvc = e.payload?.updatedService;
      if (updatedSvc) {
        setRateUpdateBanner(`Practice Rate Update: "${updatedSvc.name}" pricing updated to ${formatServiceINR(updatedSvc.visionPricing ? servicePriceDisplay(updatedSvc.visionPricing).amount : updatedSvc.price)}.`);
      } else {
        setRateUpdateBanner('Practice Rate Update: Consultation catalog updated in real time.');
      }
      setTimeout(() => setRateUpdateBanner(null), 6000);
    });

    let unsubBookings = () => {};
    try { unsubBookings = subscribeClientBookings(client.id, feed => {
      setBookings(feed.bookings); setBookingFeedState(feed.cached ? 'Offline or synchronizing: showing cached records.' : '');
    }, () => { setBookings([]); setBookingFeedState('Requests unavailable. Check sign-in and connection.'); }); }
    catch { setBookingFeedState('Client sign-in required to view consultation requests.'); }

    return () => {
      summariesActive = false;
      unsubServices();
      unsubBookings();
    };
  }, [client.id]);

  const [paymentViews, setPaymentViews] = useState<Record<string, BookingPaymentView>>({});
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [bookingQuery, setBookingQuery] = useState('');
  const [bookingPhaseFilter, setBookingPhaseFilter] = useState<BookingPhase | 'all'>('all');
  const [bookingSort, setBookingSort] = useState<BookingSort>('recent');

  const bookingKey = bookings.map((booking) => booking.id).join(',');

  useEffect(() => {
    const targets = bookings.slice(0, 25);
    if (targets.length === 0) {
      setPaymentViews({});
      setPaymentsLoading(false);
      return;
    }
    let active = true;
    setPaymentsLoading(true);
    Promise.allSettled(targets.map((booking) => loadCustomerPayment(booking.id)))
      .then((results) => {
        if (!active) return;
        const next: Record<string, BookingPaymentView> = {};
        results.forEach((result, index) => {
          if (result.status === 'fulfilled') next[targets[index].id] = result.value;
        });
        setPaymentViews(next);
      })
      .finally(() => {
        if (active) setPaymentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [client.id, bookingKey]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileBusy || !profileLoaded) return;
    setProfileBusy(true); setProfileError(''); setProfileSavedMsg(false);
    try {
      const profile = await saveClientProfile({ name, phone, birthDate, birthTime, birthCity, primaryIntention });
      setClient(previous => ({ ...previous, ...profile }));
      setProfileSavedMsg(true);
    } catch {
      setProfileError('Profile was not confirmed saved. Check sign-in and connection, then retry.');
    } finally { setProfileBusy(false); }
  };

  const handleToggleConsent = async () => {
    if (consentBusy || consentCached) return;
    setConsentBusy(true); setConsentError('');
    try { await saveClientConsent(client.id,!consentActive); }
    catch { setConsentError('Consent was not saved. Check connection and permissions.'); }
    finally { setConsentBusy(false); }
  };

  const handleRefreshBookings = async () => {
    if (bookingRefreshBusy) return;
    setBookingRefreshBusy(true);
    setBookingFeedState('Refreshing your bookings from the server…');
    try {
      setBookings(await refreshClientBookings(client.id));
      setBookingRefreshKey(key => key + 1);
      setBookingFeedState('Booking status refreshed.');
    } catch {
      setBookingFeedState('Refresh failed. Your existing booking view is unchanged.');
    } finally { setBookingRefreshBusy(false); }
  };

  const handleExportData = () => {
    const dataObj = {
      clientProfile: client,
      bookings,
      sharedSummaries: summaries,
      consentStatus: {
        active: consentActive,
        version: client.consentVersion,
        agreedDate: client.consentDate
      }
    };

    const blob = new Blob([JSON.stringify(dataObj, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Purva_Phalguni_ClientDossier_${client.id}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const today = dashboardToday();
  const summary = summarizeBookings(bookings, today, paymentViews);
  const nextBooking =
    filterBookings(bookings, { phase: 'upcoming', sort: 'date-asc' }, today)[0] ||
    filterBookings(bookings, { phase: 'active', sort: 'date-asc' }, today)[0];
  const visibleBookings = filterBookings(
    bookings,
    { query: bookingQuery, phase: bookingPhaseFilter, sort: bookingSort },
    today,
  );
  const paymentToneClass = (tone: 'positive' | 'pending' | 'negative' | 'neutral') =>
    tone === 'positive'
      ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
      : tone === 'pending'
        ? 'bg-[#FFFBEB] text-[#78350F] border-[#FDE68A]'
        : tone === 'negative'
          ? 'bg-[#FFF1F2] text-[#9F1239] border-[#FECDD3]'
          : 'bg-[#F4F1EA] text-[#526071] border-[#E8E2D8]';
  const phaseBadgeClass = (phase: BookingPhase) =>
    phase === 'active' || phase === 'upcoming'
      ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
      : phase === 'completed'
        ? 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]'
        : phase === 'awaiting_confirmation'
          ? 'bg-[#FFFBEB] text-[#78350F] border-[#FDE68A]'
          : phase === 'overdue'
            ? 'bg-[#FFF1F2] text-[#9F1239] border-[#FECDD3]'
            : 'bg-[#F4F1EA] text-[#526071] border-[#E8E2D8]';

  return (
    <div className="pp-portal py-8 px-4 sm:px-6 lg:px-8 max-w-[1440px] mx-auto">
      {/* Top Banner */}
      <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#15803D]" />
            <span className="text-xs uppercase tracking-widest text-[#8A6520] font-semibold">
              Client Confidential Haven
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#0F172A] mt-1">
            Welcome, {client.name}
          </h1>
          <p className="text-xs text-[#526071] mt-0.5">
            Your private repository for astrological consultation folios, message exchanges, and consent controls.
          </p>
          {client.email && (
            <p className="mt-1 text-[11px] text-[#78716C]">
              Signed in as {client.email}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onBookSession(client)}
            className="min-h-11 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C59B4B] flex items-center gap-2"
          >
            <Calendar className="w-4 h-4 text-[#D9A87B]" />
            <span>Book a New Session</span>
          </button>
          <button
            onClick={onExitPortal}
            className="px-3 py-1.5 rounded-lg border border-[#E8E2D8] text-xs font-medium text-[#78716C] hover:text-[#0F172A] flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Exit Portal</span>
          </button>
        </div>
      </div>

      {/* Main Layout: Sidebar Tabs + Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Navigation Tabs */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-[#E8E2D8] p-3 shadow-xs space-y-1.5">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2.5 transition-all duration-200 transform cursor-pointer active:scale-95 ${
              activeTab === 'dashboard'
                ? 'bg-[#FAF3E3] text-[#0F172A] font-bold scale-[1.03] shadow-xs ring-1 ring-[#C59B4B]/40 translate-x-1'
                : 'text-[#64748B] hover:bg-[#FAF8F5] hover:text-[#0F172A] hover:scale-[1.015]'
            }`}
          >
            <Sparkles className="w-4 h-4 text-[#C59B4B]" />
            <span>Dashboard</span>
          </button>

          <button
            onClick={() => setActiveTab('profile')}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2.5 transition-all duration-200 transform cursor-pointer active:scale-95 ${
              activeTab === 'profile'
                ? 'bg-[#FAF3E3] text-[#0F172A] font-bold scale-[1.03] shadow-xs ring-1 ring-[#C59B4B]/40 translate-x-1'
                : 'text-[#64748B] hover:bg-[#FAF8F5] hover:text-[#0F172A] hover:scale-[1.015]'
            }`}
          >
            <User className="w-4 h-4 text-[#C59B4B]" />
            <span>My Profile &amp; Birth Data</span>
          </button>

          <button
            onClick={() => setActiveTab('bookings')}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2.5 transition-all duration-200 transform cursor-pointer active:scale-95 ${
              activeTab === 'bookings'
                ? 'bg-[#FAF3E3] text-[#0F172A] font-bold scale-[1.03] shadow-xs ring-1 ring-[#C59B4B]/40 translate-x-1'
                : 'text-[#64748B] hover:bg-[#FAF8F5] hover:text-[#0F172A] hover:scale-[1.015]'
            }`}
          >
            <Calendar className="w-4 h-4 text-[#C59B4B]" />
            <span>My Bookings ({bookings.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('messages')}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2.5 transition-all duration-200 transform cursor-pointer active:scale-95 ${
              activeTab === 'messages'
                ? 'bg-[#FAF3E3] text-[#0F172A] font-bold scale-[1.03] shadow-xs ring-1 ring-[#C59B4B]/40 translate-x-1'
                : 'text-[#64748B] hover:bg-[#FAF8F5] hover:text-[#0F172A] hover:scale-[1.015]'
            }`}
          >
            <MessageSquare className="w-4 h-4 text-[#C59B4B]" />
            <span>Messages</span>
          </button>

          <button
            onClick={() => setActiveTab('summaries')}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2.5 transition-all duration-200 transform cursor-pointer active:scale-95 ${
              activeTab === 'summaries'
                ? 'bg-[#FAF3E3] text-[#0F172A] font-bold scale-[1.03] shadow-xs ring-1 ring-[#C59B4B]/40 translate-x-1'
                : 'text-[#64748B] hover:bg-[#FAF8F5] hover:text-[#0F172A] hover:scale-[1.015]'
            }`}
          >
            <FileText className="w-4 h-4 text-[#C59B4B]" />
            <span>Reading Summaries ({summaries.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('consent')}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2.5 transition-all duration-200 transform cursor-pointer active:scale-95 ${
              activeTab === 'consent'
                ? 'bg-[#FAF3E3] text-[#0F172A] font-bold scale-[1.03] shadow-xs ring-1 ring-[#C59B4B]/40 translate-x-1'
                : 'text-[#64748B] hover:bg-[#FAF8F5] hover:text-[#0F172A] hover:scale-[1.015]'
            }`}
          >
            <Shield className="w-4 h-4 text-[#C59B4B]" />
            <span>Consent &amp; Privacy</span>
          </button>
        </div>

        {/* Tab Content Panes with Smooth Entrance */}
        <div key={activeTab} className="lg:col-span-9 space-y-6 animate-fade-in-up">
          {/* Real-time Practice Rate Update Alert */}
          {rateUpdateBanner && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
                <span className="font-semibold">{rateUpdateBanner}</span>
              </div>
              <button
                onClick={() => setRateUpdateBanner(null)}
                className="text-amber-800 hover:text-black text-xs font-semibold px-2 py-0.5"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* TAB 1: DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Client overview band */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Booking overview">
                {[
                  { label: 'Upcoming sessions', value: summary.upcoming + summary.active, hint: summary.active > 0 ? 'Includes one today' : 'Confirmed ahead' },
                  { label: 'Awaiting confirmation', value: summary.awaiting_confirmation, hint: 'Requests under review' },
                  { label: 'Completed', value: summary.completed, hint: 'Past consultations' },
                  { label: 'Payments pending', value: summary.pendingPayments, hint: paymentsLoading ? 'Checking with the server…' : 'Not verified as paid' },
                ].map((tile) => (
                  <div key={tile.label} className="bg-white p-4 sm:p-5 rounded-2xl border border-[#E8E2D8] shadow-xs">
                    <span className="text-[11px] uppercase tracking-wider text-[#78716C]">{tile.label}</span>
                    <div className="text-2xl font-serif font-bold text-[#0F172A] mt-1 tabular-nums">{tile.value}</div>
                    <span className="text-[11px] text-[#7C5A1A]">{tile.hint}</span>
                  </div>
                ))}
              </div>

              {/* Upcoming Session Card */}
              {nextBooking ? (
                <div className="bg-white rounded-3xl border border-[#C59B4B] p-6 sm:p-8 shadow-sm relative overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E8E2D8]">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="text-xs uppercase tracking-wider text-emerald-800 font-semibold">
                        {bookingPhase(nextBooking, today) === 'active' ? 'Today’s Session' : 'Next Upcoming Session'}
                      </span>
                    </div>
                    <span className="text-xs font-mono text-[#78716C]">{nextBooking.date}</span>
                  </div>

                  <div className="mt-4">
                    <h3 className="text-2xl font-serif font-bold text-[#0F172A]">{nextBooking.serviceName}</h3>
                    <p className="text-xs text-[#526071] mt-1">
                      Practitioner: <strong>{nextBooking.affiliateName}</strong> · Time: <strong>{nextBooking.timeSlot}</strong>
                    </p>
                    <p className="text-xs text-[#526071] mt-2">
                      Consultation: <strong>{nextBooking.consultationMode === 'online_text' ? 'Online · Text' : nextBooking.consultationMode === 'in_person' ? 'In person' : 'To be confirmed'}</strong>
                      {nextBooking.consultationMode === 'online_text' && nextBooking.communicationChannel ? <> · Preferred channel: <strong className="capitalize">{nextBooking.communicationChannel}</strong></> : null}
                    </p>
                    {nextBooking.publicReference && (
                      <p className="text-xs text-[#78716C] mt-2 font-mono">Reference {nextBooking.publicReference}</p>
                    )}
                    {(() => {
                      const payment = paymentStatusPresentation(nextBooking, paymentViews[nextBooking.id]);
                      return (
                        <div className={`mt-3 inline-flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-[11px] ${paymentToneClass(payment.tone)}`}>
                          <span className="font-semibold">{payment.label}</span>
                          <span className="opacity-80">{payment.detail}</span>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="mt-6 border-t border-[#E8E2D8] pt-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[11px] text-[#78716C] max-w-md">
                      {nextBooking.consultationMode === 'online_text'
                        ? 'Your selected text channel is recorded with this booking. No message is sent automatically.'
                        : nextBooking.consultationMode === 'in_person'
                          ? 'In-person location and arrival arrangements will be shared separately.'
                          : 'Your consultation arrangements will be confirmed by the practitioner.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('bookings')}
                      className="min-h-11 rounded-xl border border-[#E8E2D8] px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#FAF8F5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                    >
                      Manage this booking
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-3xl border border-[#E8E2D8] p-8 text-center">
                  <Calendar className="w-8 h-8 text-[#C59B4B] mx-auto mb-2 opacity-50" />
                  <h3 className="text-lg font-serif font-bold text-[#0F172A]">No Upcoming Sessions</h3>
                  <p className="text-xs text-[#526071] mt-1">
                    Choose an available consultation and submit a request from your authenticated account.
                  </p>
                  <button
                    type="button"
                    onClick={() => onBookSession(client)}
                    className="mt-4 min-h-11 rounded-xl bg-[#C59B4B] px-5 py-2.5 text-xs font-semibold text-[#171410] hover:bg-[#B58B3F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                  >
                    Explore Available Sessions
                  </button>
                </div>
              )}

              {/* Quick Info Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-[#E8E2D8]">
                  <span className="text-xs text-[#78716C]">Assigned Practitioner</span>
                  <div className="text-base font-serif font-bold text-[#0F172A] mt-1">
                    {assignedAffiliate?.name || (client.assignedAffiliateId ? 'Assigned practitioner' : 'Not yet assigned')}
                  </div>
                  <span className="text-[11px] text-[#8A6520]">
                    {assignedAffiliate?.specialty || 'View authorized conversations in Messages'}
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-[#E8E2D8]">
                  <span className="text-xs text-[#78716C]">Informed Consent</span>
                  <div className="text-base font-serif font-bold text-[#0F172A] mt-1">
                    {consentActive ? `Active (${client.consentVersion || 'current version'})` : 'Withdrawn'}
                  </div>
                  <span className="text-[11px] text-[#78716C]">{consentCached ? "Consent status unavailable offline" : "Status synced from your consent record"}</span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-[#E8E2D8]">
                  <span className="text-xs text-[#78716C]">Archived Summaries</span>
                  <div className="text-base font-serif font-bold text-[#0F172A] mt-1">
                    {summaries.length} Folios
                  </div>
                  <span className="text-[11px] text-[#78716C]">Practitioner-shared records only</span>
                </div>
              </div>

              {/* Practice Consultation Schedule & Live Rates Card */}
              <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E8E2D8]">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#C59B4B]" />
                    <h4 className="text-lg font-serif font-bold text-[#0F172A]">
                      Sanctuary Consultation Schedule &amp; Live Rates
                    </h4>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#ECFDF5] text-[10px] font-mono text-[#065F46] border border-[#A7F3D0] self-start sm:self-auto">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
                    <span>Real-Time Practice Sync</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {services.filter((s) => s.isActive).map((s) => (
                    <div key={s.id} className="p-4 rounded-2xl bg-[#FCFBF9] border border-[#E8E2D8] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] text-[#A87F32] font-semibold">{s.code}</span>
                        <span className="font-serif font-bold text-sm text-[#0F172A]"><ServicePrice service={s} /></span>
                      </div>
                      <h5 className="font-serif font-bold text-xs text-[#0F172A]">{s.name}</h5>
                      <p className="text-[10px] text-[#78716C] line-clamp-2">{s.shortDesc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PROFILE & BIRTH DATA */}
          {activeTab === 'profile' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm">
              <h3 className="text-xl font-serif font-bold text-[#0F172A] pb-3 border-b border-[#E8E2D8]">
                Personal Coordinates &amp; Contact Profile
              </h3>
              <p className="text-xs text-[#64748B] mt-1">
                Your profile and birth details are saved securely to your account.
              </p>

              {profileSavedMsg && (
                <div className="mt-4 p-3 bg-emerald-50 text-emerald-800 rounded-xl text-xs flex items-center gap-2 border border-emerald-200">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Profile and birth coordinates saved to your account.</span>
                </div>
              )}

              {profileBusy && <p role="status" className="mt-4 text-xs">Loading or saving profile…</p>}
              {profileError && <p role="alert" className="mt-4 text-xs text-red-700">{profileError}</p>}
              <form onChange={() => setProfileSavedMsg(false)} onSubmit={handleSaveProfile} className="mt-6 space-y-4 text-xs">
                <fieldset disabled={profileBusy || !profileLoaded} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Legal Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Phone
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Birth Date (YYYY-MM-DD)
                    </label>
                    <input
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Exact Minute of Birth (24h)
                    </label>
                    <input
                      type="time"
                      value={birthTime}
                      onChange={(e) => setBirthTime(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Birth City &amp; Country
                    </label>
                    <input
                      type="text"
                      value={birthCity}
                      onChange={(e) => setBirthCity(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Primary Reflective Intention
                    </label>
                    <textarea
                      rows={3}
                      value={primaryIntention}
                      onChange={(e) => setPrimaryIntention(e.target.value)}
                      className="w-full p-3 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>
                </fieldset>

                <div className="pt-4 text-right">
                  <MagneticButton type="submit" disabled={profileBusy || !profileLoaded} variant="primary" reducedMotion={reducedMotion}>
                    <span>Save Changes</span>
                  </MagneticButton>
                </div>
              </form>
            </div>
          )}

          {/* TAB 3: BOOKINGS */}
          {activeTab === 'bookings' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E2D8] pb-3">
                <h3 className="text-xl font-serif font-bold text-[#0F172A]">
                  Your Consultation Requests &amp; Sessions
                </h3>
                <button
                  type="button"
                  onClick={() => onBookSession(client)}
                  className="min-h-11 rounded-xl border border-[#C59B4B] px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#FAF3E3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C59B4B]"
                >
                  Book a New Session
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => void handleRefreshBookings()} disabled={bookingRefreshBusy}
                  className="min-h-11 rounded-lg border border-[#D9A87B] px-4 py-2 text-sm disabled:opacity-50">
                  {bookingRefreshBusy ? 'Refreshing…' : 'Refresh'}
                </button>
                <span className="text-[11px] text-[#78716C]" role="status" aria-live="polite">
                  {paymentsLoading ? 'Checking payment status with the server…' : `Showing ${visibleBookings.length} of ${bookings.length} bookings`}
                </span>
              </div>

              {bookingFeedState && <p role="status" aria-live="polite" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{bookingFeedState}</p>}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,11rem)_minmax(0,11rem)]">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Search bookings
                  <input
                    type="search"
                    value={bookingQuery}
                    onChange={(event) => setBookingQuery(event.target.value)}
                    placeholder="Reference, service, date or practitioner"
                    className="mt-1 min-h-11 w-full rounded-xl border border-[#E8E2D8] bg-white px-3 text-sm font-normal normal-case tracking-normal text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                  />
                </label>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Status
                  <select
                    value={bookingPhaseFilter}
                    onChange={(event) => setBookingPhaseFilter(event.target.value as BookingPhase | 'all')}
                    className="mt-1 min-h-11 w-full rounded-xl border border-[#E8E2D8] bg-white px-3 text-sm font-normal normal-case tracking-normal text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                  >
                    <option value="all">All bookings</option>
                    <option value="upcoming">Upcoming</option>
                    <option value="active">Today</option>
                    <option value="awaiting_confirmation">Awaiting confirmation</option>
                    <option value="overdue">Past — completion not recorded</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </label>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Sort by
                  <select
                    value={bookingSort}
                    onChange={(event) => setBookingSort(event.target.value as BookingSort)}
                    className="mt-1 min-h-11 w-full rounded-xl border border-[#E8E2D8] bg-white px-3 text-sm font-normal normal-case tracking-normal text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                  >
                    <option value="recent">Most recently requested</option>
                    <option value="date-asc">Session date — soonest first</option>
                    <option value="date-desc">Session date — latest first</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter bookings by status">
                {(['all', 'upcoming', 'active', 'awaiting_confirmation', 'overdue', 'completed', 'cancelled'] as const).map((phase) => (
                  <button
                    key={phase}
                    type="button"
                    aria-pressed={bookingPhaseFilter === phase}
                    onClick={() => setBookingPhaseFilter(phase)}
                    className={`min-h-11 rounded-xl border px-3 py-2 text-[11px] font-semibold ${
                      bookingPhaseFilter === phase
                        ? 'border-[#C59B4B] bg-[#FAF3E3] text-[#0F172A]'
                        : 'border-[#E8E2D8] bg-white text-[#526071] hover:bg-[#FAF8F5]'
                    } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]`}
                  >
                    {phase === 'all' ? 'All' : bookingPhaseLabel[phase]}
                  </button>
                ))}
              </div>

              <p className="text-xs text-[#526071]">Pending requests do not confirm appointments or payment. Contact the administrator for cancellation or schedule changes.</p>

              {bookings.length === 0 ? (
                <div className="rounded-2xl border border-[#E8E2D8] bg-[#FAF8F5] p-8 text-center">
                  <FileText className="mx-auto mb-2 h-8 w-8 text-[#C59B4B] opacity-60" />
                  <h4 className="font-serif text-base font-bold text-[#0F172A]">No consultation requests yet</h4>
                  <p className="mt-1 text-xs text-[#526071]">When you book a session it appears here with its reference, schedule and payment status.</p>
                </div>
              ) : visibleBookings.length === 0 ? (
                <div className="rounded-2xl border border-[#E8E2D8] bg-[#FAF8F5] p-8 text-center">
                  <h4 className="font-serif text-base font-bold text-[#0F172A]">No bookings match these filters</h4>
                  <button
                    type="button"
                    onClick={() => { setBookingQuery(''); setBookingPhaseFilter('all'); }}
                    className="mt-3 min-h-11 rounded-xl border border-[#E8E2D8] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#FAF3E3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {visibleBookings.map((b) => {
                    const phase = bookingPhase(b, today);
                    const view = paymentViews[b.id];
                    const payment = paymentStatusPresentation(b, view);
                    return (
                      <div
                        key={b.id}
                        className="p-5 rounded-2xl bg-[#FCFBF9] border border-[#E8E2D8] grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-serif font-bold text-base text-[#0F172A]">{b.serviceName}</span>
                            <span className={`text-[10px] uppercase font-semibold px-2 py-0.5 rounded border ${phaseBadgeClass(phase)}`}>
                              {bookingPhaseLabel[phase]}
                            </span>
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${paymentToneClass(payment.tone)}`}>
                              {payment.label}
                            </span>
                          </div>
                          {b.publicReference && (
                            <p className="mt-1 font-mono text-[11px] text-[#78716C]">Reference {b.publicReference}</p>
                          )}
                          <dl className="mt-2 grid gap-x-4 gap-y-1 text-xs text-[#526071] sm:grid-cols-2">
                            <div><dt className="inline font-semibold text-[#0F172A]">When: </dt><dd className="inline">{b.date} · {b.timeSlot} {b.appointmentTimezone ? `(${b.appointmentTimezone})` : ''}</dd></div>
                            <div><dt className="inline font-semibold text-[#0F172A]">Practitioner: </dt><dd className="inline">{b.affiliateName}</dd></div>
                            <div><dt className="inline font-semibold text-[#0F172A]">Consultation: </dt><dd className="inline">{b.consultationMode === 'online_text' ? 'Online · Text' : b.consultationMode === 'in_person' ? 'In person' : 'To be confirmed'}</dd></div>
                            <div><dt className="inline font-semibold text-[#0F172A]">Channel: </dt><dd className="inline capitalize">{b.communicationChannel || 'Not recorded'}</dd></div>
                            <div><dt className="inline font-semibold text-[#0F172A]">Service approval: </dt><dd className="inline">{b.serviceAcceptance?.status === 'accepted' ? 'Accepted' : b.serviceAcceptance?.status === 'declined' ? 'Declined' : 'Pending review'}</dd></div>
                            <div><dt className="inline font-semibold text-[#0F172A]">Amount: </dt><dd className="inline tabular-nums">{b.currency === 'INR' ? `₹${b.amount}` : 'Currency not recorded'}</dd></div>
                          </dl>
                          <p className="mt-2 text-[11px] text-[#526071]">{payment.detail}</p>
                          <p className="text-[11px] text-[#7C5A1A] mt-1 font-medium">
                            Catalog rate today: {(() => { const svc = services.find((s) => s.id === b.serviceId || s.name === b.serviceName); return svc ? <ServicePrice service={svc} /> : 'Unavailable'; })()}
                          </p>
                        </div>

                        <div className="flex flex-col gap-2 lg:items-end lg:min-w-56">
                          {b.pricingSnapshot?.source === 'publicCatalog/vision' && b.currency === 'INR' && (
                            <a className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#D9A87B] px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#FAF3E3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C59B4B]" href={`${import.meta.env.BASE_URL}?booking=${encodeURIComponent(b.id)}`}>
                              Resume booking / payment status
                            </a>
                          )}
                          <BookingDocumentActions bookingId={b.id} payment={bookingPaymentView(b, view)} />
                          {(b.paymentStatus === 'paid' || b.paymentStatus === 'refunded') && (
                            <RefundRequestPanel bookingId={b.id} />
                          )}
                          <span className="font-serif font-bold text-base text-[#0F172A] tabular-nums lg:text-right">
                            {b.currency === 'INR' ? `₹${b.amount}` : 'Currency not recorded'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Consultation Rate Schedule Reference */}
              <div className="pt-6 border-t border-[#E8E2D8] space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-serif font-bold text-sm text-[#0F172A]">
                    Practice Rate Schedule
                  </h4>
                  <span className="text-[10px] font-mono text-emerald-700 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Real-time Synced</span>
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {services.filter((s) => s.isActive).map((s) => (
                    <div key={s.id} className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E8E2D8] text-xs space-y-1">
                      <div className="font-bold text-[#0F172A]">{s.name}</div>
                      <div className="text-[#64748B] text-[11px]">
                        <span className="font-mono font-bold text-[#0F172A]"><ServicePrice service={s} /></span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: MESSAGES */}
          {activeTab === 'messages' && <PersistentMessages actorId={client.id} />}

          {/* TAB 5: READING SUMMARIES */}
          {activeTab === 'summaries' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              <h3 className="text-xl font-serif font-bold text-[#0F172A] pb-3 border-b border-[#E8E2D8]">
                Reading Summaries &amp; Homework Folios
              </h3>
              <p className="text-xs text-[#64748B]">
                Only folios explicitly finalized and shared by your practitioner appear in this private sanctuary archive.
              </p>

              {summaryError ? (
                <p role="alert" className="p-4 text-xs text-red-800">{summaryError}</p>
              ) : summaries.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#78716C] bg-[#FAF8F5] rounded-2xl border border-[#E8E2D8]">
                  No reading summaries have been shared yet. Summaries are delivered following completed consultations.
                </div>
              ) : (
                <div className="space-y-6">
                  {summaries.map((s) => (
                    <div key={s.id} className="p-6 rounded-2xl bg-[#FCFBF9] border border-[#E8E2D8] space-y-4">
                      <div className="flex items-center justify-between pb-3 border-b border-[#E8E2D8]/60">
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-[#A87F32] font-semibold">
                            Practitioner Folio · {s.authorName}
                          </span>
                          <h4 className="text-lg font-serif font-bold text-[#0F172A] mt-0.5">
                            {s.title}
                          </h4>
                        </div>
                        <span className="text-xs font-mono text-[#78716C]">
                          {s.sharedAt?.slice(0, 10)}
                        </span>
                      </div>

                      <div className="space-y-3 text-xs text-[#526071] leading-relaxed">
                        <div>
                          <strong className="text-[#0F172A] block uppercase text-[10px] mb-1">
                            Core Astrological Chronos:
                          </strong>
                          <p className="bg-white p-3 rounded-xl border border-[#E8E2D8]">
                            {s.coreAstrologicalFocus}
                          </p>
                        </div>

                        <div>
                          <strong className="text-[#0F172A] block uppercase text-[10px] mb-1">
                            Cartomantic Spread Observations:
                          </strong>
                          <p className="bg-white p-3 rounded-xl border border-[#E8E2D8] whitespace-pre-wrap">
                            {s.cartomancySpreads}
                          </p>
                        </div>

                        <div>
                          <strong className="text-[#0F172A] block uppercase text-[10px] mb-1">
                            Somatic Pacing &amp; Reflective Insights:
                          </strong>
                          <p className="bg-white p-3 rounded-xl border border-[#E8E2D8]">
                            {s.reflectiveInsights}
                          </p>
                        </div>

                        <div>
                          <strong className="text-[#0F172A] block uppercase text-[10px] mb-1">
                            Suggested Contemplative Inquiries:
                          </strong>
                          <ul className="list-disc pl-4 space-y-1">
                            {s.suggestedContemplations.map((c, idx) => (
                              <li key={idx}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: CONSENT & PRIVACY SETTINGS */}
          {activeTab === 'consent' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              <h3 className="text-xl font-serif font-bold text-[#0F172A] pb-3 border-b border-[#E8E2D8]">
                Consent Controls &amp; Data Sovereignty
              </h3>

              {/* Consent Status Switch */}
              <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E8E2D8] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h4 className="text-sm font-serif font-bold text-[#0F172A]">
                    Astrological Chart Calculation Consent
                  </h4>
                  <p className="text-xs text-[#526071] mt-1 max-w-md">
                    Authorizes your assigned practitioner to calculate your Sidereal Lahiri Kundali via the local astrological engine (external JHora provider not connected). You can revoke this permission at any moment.
                  </p>
                  <span className="text-[10px] font-mono text-[#78716C] mt-2 block">
                    Consent Version: {client.consentVersion} · Agreed: {client.consentDate}
                  </span>
                </div>

                <button
                  onClick={handleToggleConsent}
                  disabled={consentBusy || consentCached || !!consentError}
                  className={`px-4 py-2 rounded-xl text-xs font-medium transition-colors ${
                    consentActive
                      ? 'bg-red-50 text-red-800 border border-red-200 hover:bg-red-100'
                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  {consentBusy ? 'Saving consent…' : consentActive ? 'Withdraw Consent' : 'Grant Consent'}
                </button>
              </div>

              {consentError && <p role="alert" className="text-sm text-red-700">{consentError}</p>}
              {consentCached && <p role="status" className="text-sm">Connect to load current consent before making changes.</p>}
              <p className="text-xs">Withdrawing consent blocks confirmation. Granting it again does not revive an older request; submit a new request with fresh per-request consent. Review the{' '}
                <a href={appHref('/privacy-policy')} target="_blank" rel="noopener noreferrer" className="underline">Privacy Policy</a>.
              </p>
              {/* Non-Medical Notice Banner */}
              <div className="p-4 rounded-xl bg-[#FAF3E3] border border-[#EBDAB5] text-xs text-[#7A5B20] flex items-start gap-3">
                <HeartPulse className="w-4 h-4 text-[#C59B4B] shrink-0 mt-0.5" />
                <p>{settings.requiredDisclaimer}{' '}
                  <a href={appHref('/medical-disclaimer')} target="_blank" rel="noopener noreferrer" className="font-semibold underline">Read the Medical Disclaimer</a>.
                </p>
              </div>

              {/* Data Export & Account Deletion Actions */}
              <div className="pt-4 border-t border-[#E8E2D8] flex flex-wrap items-center justify-between gap-4">
                <button
                  onClick={handleExportData}
                  className="px-4 py-2 bg-white border border-[#E8E2D8] hover:border-[#C59B4B] text-[#0F172A] rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download My Complete Record (.json)</span>
                </button>

                <button type="button" disabled aria-describedby="deletion-unavailable"
                  className="px-4 py-2 bg-white border border-red-200 text-red-700 rounded-xl text-xs font-medium flex items-center gap-1.5 opacity-60 cursor-not-allowed">
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Account Deletion Unavailable</span>
                </button>
              </div>
              <p id="deletion-unavailable" className="text-xs text-[#526071]">Account deletion requests are not supported here yet. No deletion request has been submitted and no automatic deletion is scheduled.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
