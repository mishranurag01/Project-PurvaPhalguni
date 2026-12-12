import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Search,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { WorkspaceState } from "./WorkspaceState";
import type { BookingSession } from "../../types/practice";
import {
  bookingPhase,
  bookingPhaseLabel,
  bookingWarnings,
  dashboardToday,
  filterBookings,
  paymentStatusPresentation,
  summarizeBookings,
  type BookingPhase,
  type BookingSort,
} from "../../shared/dashboardPresentation";

export interface MonitoringDashboardProps {
  bookings: BookingSession[];
  loading: boolean;
  error: string;
  onOpenBooking: (bookingId: string) => void;
}

const PAGE_SIZE = 8;

type MonitorTab = "bookings" | "payments";
type PaymentFilter = "all" | "verified" | "pending" | "recorded_paid" | "free" | "refunded";

const paymentToneClass = (tone: "positive" | "pending" | "negative" | "neutral") =>
  tone === "positive"
    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
    : tone === "pending"
      ? "bg-amber-50 text-amber-900 border-amber-200"
      : tone === "negative"
        ? "bg-rose-50 text-rose-800 border-rose-200"
        : "bg-[#F4F1EA] text-[#526071] border-[#E8E2D8]";

const phaseToneClass = (phase: BookingPhase) =>
  phase === "active" || phase === "upcoming"
    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
    : phase === "completed"
      ? "bg-blue-50 text-blue-800 border-blue-200"
      : phase === "awaiting_confirmation"
        ? "bg-amber-50 text-amber-900 border-amber-200"
        : phase === "overdue"
          ? "bg-rose-50 text-rose-800 border-rose-200"
          : "bg-[#F4F1EA] text-[#526071] border-[#E8E2D8]";

function timestamp(value?: string) {
  if (!value) return "not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 16).replace("T", " ");
}

/**
 * Read-only operational monitoring. Every number and warning below is computed
 * from booking records already stored in Firestore; nothing is estimated,
 * sampled or fabricated. Gateway order state is never inferred here.
 */
export function MonitoringDashboard({
  bookings,
  loading,
  error,
  onOpenBooking,
}: MonitoringDashboardProps) {
  const today = dashboardToday();
  const summary = useMemo(() => summarizeBookings(bookings, today), [bookings, today]);
  const warnings = useMemo(() => bookingWarnings(bookings, today), [bookings, today]);
  const [tab, setTab] = useState<MonitorTab>("bookings");
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState<BookingPhase | "all">("all");
  const [sort, setSort] = useState<BookingSort>("recent");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("all");
  const [page, setPage] = useState(1);

  const paid = bookings.filter((booking) => booking.paymentStatus === "paid");
  const gatewayVerified = paid.filter(
    (booking) => booking.paymentVerification?.method === "payment_gateway_verified",
  );
  const legacyPaid = paid.filter(
    (booking) => booking.paymentVerification?.method === "manual_upi_reconciled",
  );
  const unverifiedPaid = paid.length - gatewayVerified.length - legacyPaid.length;
  const refunded = bookings.filter((booking) => booking.paymentStatus === "refunded").length;

  const recent = useMemo(
    () =>
      [...bookings]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5),
    [bookings],
  );
  const lastBookingAt = recent[0]?.createdAt;
  const lastVerifiedAt = useMemo(
    () =>
      gatewayVerified
        .map((booking) => booking.paymentVerification?.verifiedAt || "")
        .filter(Boolean)
        .sort()
        .at(-1),
    [gatewayVerified],
  );

  const rows = useMemo(() => {
    const filtered = filterBookings(bookings, { query, phase, sort }, today);
    if (tab === "bookings") return filtered;
    return filtered.filter((booking) => {
      const presentation = paymentStatusPresentation(booking);
      const key = presentation.key;
      if (paymentFilter === "all") return true;
      if (paymentFilter === "verified") return presentation.verified;
      if (paymentFilter === "free") return key === "free";
      if (paymentFilter === "refunded") return key === "refunded";
      if (paymentFilter === "pending") return key === "pending" || key === "unverified_paid" || key === "expired" || key === "failed";
      return key === "legacy_paid" || key === "unverified_paid";
    });
  }, [bookings, query, phase, sort, tab, paymentFilter, today]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  return (
    <section aria-labelledby="monitoring-heading" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-[11px] uppercase tracking-[0.18em] text-[#7C5A1A] font-semibold">
            Operational monitoring
          </span>
          <h2 id="monitoring-heading" className="mt-1 font-serif text-2xl font-bold text-[#0F172A]">
            Bookings, payments and what needs attention
          </h2>
          <p className="mt-1 text-xs text-[#526071] max-w-2xl">
            Computed from stored booking records only. A payment shows as verified only when trusted
            server-side evidence is recorded; a browser redirect never counts.
          </p>
        </div>
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] ${
            error
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
          role="status"
          aria-live="polite"
        >
          <Activity className="h-4 w-4" aria-hidden="true" />
          {loading
            ? "Reading stored records…"
            : error
              ? `Monitoring data unavailable: ${error}`
              : `${bookings.length} booking records loaded`}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Total bookings", value: summary.total, hint: "All records" },
          { label: "Awaiting confirmation", value: summary.awaiting_confirmation, hint: "Requests under review" },
          { label: "Upcoming", value: summary.upcoming + summary.active, hint: summary.active > 0 ? `${summary.active} today` : "Confirmed ahead" },
          { label: "Completed", value: summary.completed, hint: "Closed sessions" },
          { label: "Gateway-verified payments", value: gatewayVerified.length, hint: "Provider evidence stored" },
          { label: "Recorded paid — evidence missing", value: unverifiedPaid, hint: "Not shown as verified" },
          { label: "Payments pending", value: summary.pendingPayments, hint: "No verified payment yet" },
          { label: "Refunds recorded", value: refunded, hint: "Refund entries" },
        ].map((tile) => (
          <div key={tile.label} className="rounded-2xl border border-[#E8E2D8] bg-white p-4 shadow-xs">
            <span className="text-[10px] uppercase tracking-wider text-[#78716C]">{tile.label}</span>
            <div className="mt-1 font-serif text-2xl font-bold tabular-nums text-[#0F172A]">{tile.value}</div>
            <span className="text-[11px] text-[#7C5A1A]">{tile.hint}</span>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#E8E2D8] bg-white p-5">
          <h3 className="flex items-center gap-2 font-serif text-base font-bold text-[#0F172A]">
            <AlertTriangle className="h-4 w-4 text-[#7C5A1A]" aria-hidden="true" />
            Attention required
          </h3>
          {loading && bookings.length === 0 ? (
            <div className="mt-3 space-y-2" aria-hidden="true">
              <div className="h-4 w-3/4 animate-pulse rounded bg-[#F1EDE5]" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-[#F1EDE5]" />
            </div>
          ) : error && bookings.length === 0 ? (
            <p className="mt-3 text-xs text-[#526071]">
              Warnings cannot be evaluated because monitoring data is unavailable. No warning is
              assumed either way.
            </p>
          ) : warnings.length === 0 ? (
            <p className="mt-3 flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              No integrity or stale-operation warnings in the loaded records.
            </p>
          ) : (
            <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1 text-xs" role="list">
              {warnings.slice(0, 20).map((warning) => (
                <li key={`${warning.bookingId}-${warning.message}`} className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950">
                  <span className="font-mono text-[11px] font-semibold">{warning.reference}</span>
                  <span className="flex-1">{warning.message}</span>
                  <button
                    type="button"
                    onClick={() => onOpenBooking(warning.bookingId)}
                    className="min-h-9 shrink-0 rounded-lg border border-amber-300 bg-white px-2 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                  >
                    Inspect
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-[#E8E2D8] bg-white p-5">
          <h3 className="flex items-center gap-2 font-serif text-base font-bold text-[#0F172A]">
            <ShieldCheck className="h-4 w-4 text-[#7C5A1A]" aria-hidden="true" />
            System and data health
          </h3>
          <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <div className="rounded-xl bg-[#FAF8F5] px-3 py-2">
              <dt className="text-[10px] uppercase tracking-wider text-[#78716C]">Monitoring source</dt>
              <dd className="font-semibold text-[#0F172A]">Firestore booking records</dd>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] px-3 py-2">
              <dt className="text-[10px] uppercase tracking-wider text-[#78716C]">Latest booking recorded</dt>
              <dd className="font-semibold tabular-nums text-[#0F172A]">{timestamp(lastBookingAt)}</dd>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] px-3 py-2">
              <dt className="text-[10px] uppercase tracking-wider text-[#78716C]">Latest verified payment</dt>
              <dd className="font-semibold tabular-nums text-[#0F172A]">{timestamp(lastVerifiedAt)}</dd>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] px-3 py-2">
              <dt className="text-[10px] uppercase tracking-wider text-[#78716C]">Open warnings</dt>
              <dd className="font-semibold tabular-nums text-[#0F172A]">{warnings.length}</dd>
            </div>
          </dl>
          <p className="mt-3 text-[11px] leading-relaxed text-[#526071]">
            Webhook delivery and provider uptime are not inferred here. Gateway order state is read
            from the server's payment review for a selected booking. Payment initiation never waits
            on this dashboard.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-[#E8E2D8] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E2D8] pb-3">
          <div className="flex gap-2" role="tablist" aria-label="Monitoring view">
            {([
              ["bookings", "Booking monitoring", CalendarDays],
              ["payments", "Payment monitoring", CreditCard],
            ] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                type="button"
                onClick={() => resetPage(setTab)(id)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A] ${
                  tab === id
                    ? "border-[#C59B4B] bg-[#FAF3E3] text-[#0F172A]"
                    : "border-[#E8E2D8] bg-white text-[#526071] hover:bg-[#FAF8F5]"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-[#78716C]" role="status" aria-live="polite">
            {rows.length} matching {rows.length === 1 ? "record" : "records"}
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#78716C] sm:col-span-2">
            {tab === "bookings" ? "Search bookings" : "Search payments"}
            <span className="relative mt-1 block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C5A1A]" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => resetPage(setQuery)(event.target.value)}
                placeholder="Reference, client, service or date"
                className="min-h-11 w-full rounded-xl border border-[#E8E2D8] bg-white pl-9 pr-3 text-sm font-normal normal-case tracking-normal text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
              />
            </span>
          </label>
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
            Booking status
            <select
              value={phase}
              onChange={(event) => resetPage(setPhase)(event.target.value as BookingPhase | "all")}
              className="mt-1 min-h-11 w-full rounded-xl border border-[#E8E2D8] bg-white px-3 text-sm font-normal normal-case tracking-normal text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
            >
              <option value="all">All statuses</option>
              <option value="upcoming">Upcoming</option>
              <option value="active">Today</option>
              <option value="awaiting_confirmation">Awaiting confirmation</option>
              <option value="overdue">Past — not completed</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          {tab === "payments" ? (
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
              Payment state
              <select
                value={paymentFilter}
                onChange={(event) => resetPage(setPaymentFilter)(event.target.value as PaymentFilter)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E8E2D8] bg-white px-3 text-sm font-normal normal-case tracking-normal text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
              >
                <option value="all">All payments</option>
                <option value="verified">Gateway verified</option>
                <option value="pending">Pending, failed or expired</option>
                <option value="recorded_paid">Recorded paid</option>
                <option value="free">No payment required</option>
                <option value="refunded">Refunded</option>
              </select>
            </label>
          ) : (
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
              Sort by
              <select
                value={sort}
                onChange={(event) => resetPage(setSort)(event.target.value as BookingSort)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#E8E2D8] bg-white px-3 text-sm font-normal normal-case tracking-normal text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
              >
                <option value="recent">Most recently requested</option>
                <option value="date-asc">Session date — soonest first</option>
                <option value="date-desc">Session date — latest first</option>
              </select>
            </label>
          )}
        </div>

        {loading && bookings.length === 0 ? (
          <div className="mt-4 space-y-2" aria-hidden="true">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="h-16 animate-pulse rounded-xl bg-[#F4F1EA]" />
            ))}
          </div>
        ) : error && bookings.length === 0 ? (
          <div className="mt-4">
            <WorkspaceState kind="error" title="Monitoring data unavailable">
              {error}. No records are shown rather than stale or invented figures.
            </WorkspaceState>
          </div>
        ) : rows.length === 0 ? (
          <p className="mt-4 rounded-xl border border-[#E8E2D8] bg-[#FAF8F5] px-4 py-6 text-center text-xs text-[#526071]">
            {bookings.length === 0
              ? "No bookings have been recorded yet."
              : "No records match these filters. Adjust the search or status."}
          </p>
        ) : (
          <>
            <ul className="mt-4 space-y-2" role="list">
              {pageRows.map((booking) => {
                const currentPhase = bookingPhase(booking, today);
                const payment = paymentStatusPresentation(booking);
                const reference = booking.publicReference || booking.id;
                return (
                  <li key={booking.id} className="rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#7C5A1A]">{reference}</span>
                          <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${phaseToneClass(currentPhase)}`}>
                            {bookingPhaseLabel[currentPhase]}
                          </span>
                          <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${paymentToneClass(payment.tone)}`}>
                            {payment.label}
                          </span>
                        </div>
                        <p className="mt-1 font-serif text-sm font-bold text-[#0F172A]">{booking.serviceName}</p>
                        <div className={`mt-1 grid gap-x-4 gap-y-0.5 text-[11px] text-[#526071] ${tab === "payments" ? "grid-cols-1" : "sm:grid-cols-2"}`}>
                          <p className="break-words"><span className="font-semibold text-[#0F172A]">Client: </span>{booking.clientName}</p>
                          <p className="break-words"><span className="font-semibold text-[#0F172A]">When: </span>{booking.date} · {booking.timeSlot}</p>
                          <p className="break-words"><span className="font-semibold text-[#0F172A]">Consultation: </span>{booking.consultationMode === "online_text" ? "Online · Text" : booking.consultationMode === "in_person" ? "In person" : "Not recorded"}</p>
                          <p className="break-words"><span className="font-semibold text-[#0F172A]">Channel: </span><span className="capitalize">{booking.communicationChannel || "Not recorded"}</span></p>
                          {tab === "payments" && (
                            <>
                              <p className="break-words"><span className="font-semibold text-[#0F172A]">Amount: </span><span className="tabular-nums">{booking.currency === "INR" ? `₹${booking.amount}` : "Not recorded"}</span></p>
                              <p className="break-words"><span className="font-semibold text-[#0F172A]">Order: </span>{booking.paymentVerification?.gatewayOrderId || "No gateway order stored"}</p>
                              <p className="break-words"><span className="font-semibold text-[#0F172A]">Provider reference: </span>{booking.paymentVerification?.providerReference || "Not recorded"}{booking.paymentVerification?.verifiedAt ? ` · verified ${booking.paymentVerification.verifiedAt.slice(0, 10)}` : ""}</p>
                            </>
                          )}
                        </div>
                        {tab === "payments" && (
                          <p className="mt-1 text-[11px] text-[#526071]">{payment.detail}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenBooking(booking.id)}
                        className="min-h-11 shrink-0 rounded-xl border border-[#D9A87B] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#FAF3E3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C59B4B]"
                      >
                        Inspect booking
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[#78716C]" aria-live="polite">
                Page {safePage} of {pageCount}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  disabled={safePage <= 1}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#E8E2D8] bg-white px-3 text-xs font-semibold text-[#0F172A] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
                </button>
                <button
                  type="button"
                  onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
                  disabled={safePage >= pageCount}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#E8E2D8] bg-white px-3 text-xs font-semibold text-[#0F172A] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
                >
                  Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="rounded-2xl border border-[#E8E2D8] bg-white p-5">
        <h3 className="flex items-center gap-2 font-serif text-base font-bold text-[#0F172A]">
          <Wallet className="h-4 w-4 text-[#7C5A1A]" aria-hidden="true" />
          Recent booking activity
        </h3>
        {recent.length === 0 ? (
          <p className="mt-3 text-xs text-[#526071]">
            {loading ? "Reading stored records…" : "No booking activity recorded."}
          </p>
        ) : (
          <ol className="mt-3 space-y-2" role="list">
            {recent.map((booking) => (
              <li key={booking.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-[#0F172A]">{booking.serviceName}</span>
                  <span className="text-[#526071]"> · {booking.clientName}</span>
                  <div className="font-mono text-[10px] text-[#78716C]">{booking.publicReference || booking.id} · {timestamp(booking.createdAt)}</div>
                </div>
                <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${phaseToneClass(bookingPhase(booking, today))}`}>
                  {bookingPhaseLabel[bookingPhase(booking, today)]}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
