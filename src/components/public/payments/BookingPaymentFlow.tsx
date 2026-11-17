import React, { useEffect, useRef, useState } from "react";
import { paymentBankToday } from "../../../shared/bookingPayment";
import type { BookingPaymentView } from "../../../shared/bookingPayment";
import {
  CustomerPaymentError,
  initiateCustomerPayment,
  loadCustomerPayment,
  paymentRequest,
} from "../../../services/studio/customerPayments";
import { PaymentReceiptActions } from "../PaymentReceiptActions";
export function BookingPaymentFlow({
  bookingId,
  issuedPublicReference,
  stage,
  onStageChange,
  onMissingBooking,
  onBookingResolved,
}: {
  bookingId: string;
  issuedPublicReference?: string;
  stage: number;
  onStageChange: (stage: number) => void;
  onMissingBooking: () => void;
  onBookingResolved: (id: string, publicReference?: string) => void;
}) {
  const [view, setView] = useState<BookingPaymentView | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [lastPublicReference, setLastPublicReference] = useState(issuedPublicReference || "");
  const [referenceCopied, setReferenceCopied] = useState(false);
  const publicReference = view?.publicReference || lastPublicReference || issuedPublicReference || "";
  useEffect(() => { setReferenceCopied(false); }, [publicReference]);
  const copyPublicReference = async () => {
    if (!publicReference) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(publicReference);
      setReferenceCopied(true);
      setError("");
    } catch {
      setReferenceCopied(false);
      setError("Automatic copy is unavailable. Select and copy the booking reference manually.");
    }
  };
  const applyView = (result: BookingPaymentView) => {
    setView(result);
    if (result.publicReference) setLastPublicReference(result.publicReference);
  };
  // Long-lived tabs must stop exposing payment instructions at the server deadline.
  useEffect(() => {
    if (!view?.expiresAt || !["ready","rejected","unconfigured"].includes(view.status)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const remaining=Date.parse(view.expiresAt!)-Date.now();
      if (remaining>0) {timer=setTimeout(check,Math.min(remaining,2_147_483_647));return;}
      setView(current=>current && current.expiresAt===view.expiresAt && ["ready","rejected","unconfigured"].includes(current.status) ? {...current,status:"expired",upiUri:null,merchant:null,qrAsset:null,message:"The payment window has expired. Do not pay. If already paid, submit your UTR for independent review."} : current);
    };
    check();
    return ()=>clearTimeout(timer);
  },[view?.expiresAt,view?.status]);
  const [missing, setMissing] = useState(false);
  const [paymentRevealed, setPaymentRevealed] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(min-width:1024px)");
    const update = () => setSummaryOpen(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [reference, setReference] = useState("");
  const [paymentDate, setPaymentDate] = useState(paymentBankToday());
  const paymentInstructionsRef = useRef<HTMLElement | null>(null);
  const isMobileDevice = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  useEffect(() => {
    if (stage !== 5 || !paymentRevealed || !view?.upiUri) return;
    const frame = requestAnimationFrame(() => {
      paymentInstructionsRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
      paymentInstructionsRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [stage, paymentRevealed, view?.upiUri]);
  const claimOperation = useRef<{
    reference: string;
    paymentDate: string;
    version: number;
    operationId: string;
  } | null>(null);
  const paymentVerified = view?.status === "verified";
  const appointmentConfirmed = ["confirmed", "scheduled"].includes(view?.appointmentStatus?.toLowerCase() || "");
  const receiptHeading = appointmentConfirmed && (paymentVerified || view?.status === "not_required")
    ? "Booking confirmed"
    : paymentVerified
      ? "Payment verified"
      : view?.status === "not_required"
        ? "Booking received"
        : ["rejected", "review_required", "expired", "cancelled", "refunded"].includes(view?.status || "")
          ? "Payment requires attention"
          : "Payment under review";
  const receiptDescription = appointmentConfirmed && (paymentVerified || view?.status === "not_required")
    ? "Your appointment is confirmed."
    : paymentVerified
      ? "Your payment is verified. Appointment confirmation is pending."
      : view?.status === "not_required"
        ? "No payment is required. Appointment confirmation is pending."
        : view?.status === "rejected"
          ? "Your payment claim needs review. Please contact support before taking further action."
          : view?.status === "review_required"
            ? "Your payment requires additional review. Please contact support if needed."
            : view?.claim
              ? "Your payment reference has been received and is awaiting verification."
              : "Your booking is saved. Payment verification is not complete.";
  const running = useRef(false);
  const refresh = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await loadCustomerPayment(bookingId);
      setMissing(false);
      applyView(result);
      if (result.claim || (result.status === "expired" && result.attemptId)) setPaymentRevealed(true);
      if (result.bookingId !== bookingId) onBookingResolved(result.bookingId,result.publicReference);
      if (result.status === "verified" || result.status === "not_required") onStageChange(6);
    } catch (e) {
      setView(null);
      setMissing(e instanceof CustomerPaymentError && e.status === 404);
      setError(e instanceof Error ? e.message : "Could not check payment.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  useEffect(() => {
    setView(null);
    setPaymentRevealed(false);
    claimOperation.current = null;
    void refresh();
  }, [bookingId]);
  // No visibility-change/UPI callback can grant success. Status always comes from the backend.
  const initialize = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await initiateCustomerPayment(bookingId);
      applyView(result);
      if (result.upiUri && result.merchant) setPaymentRevealed(true);
    } catch (e) {
      setView(null);
      setError(
        e instanceof Error
          ? e.message
          : "Could not initialize payment. Retry safely.",
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const submitClaim = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!view || running.current) return;
    const operation = claimOperation.current || {
      reference,
      paymentDate: paymentDate === paymentBankToday() ? paymentBankToday() : paymentDate,
      version: view.version,
      operationId: crypto.randomUUID(),
    };
    claimOperation.current = operation;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      applyView(
        await paymentRequest<BookingPaymentView>(
          encodeURIComponent(bookingId) + "/payment/claim",
          operation,
        ),
      );
      claimOperation.current = null;
      onStageChange(6);
      setNotice(
        "Reference submitted for independent bank verification. This is not a paid receipt.",
      );
    } catch (e) {
      setView(null);
      setError(
        (e instanceof Error ? e.message : "Submission unavailable.") +
          " Refresh status before changing details. Retrying sends the same saved claim.",
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="booking-payment-flow">
      <div className="booking-payment-main">
        <div className="payment-reference flex flex-wrap items-center gap-y-1">
          <span className="mr-2 sm:mr-3">Booking reference</span>
          <strong className="select-text break-all">{publicReference || (busy ? "Retrieving…" : "Reference not yet recovered")}</strong>
          {publicReference && (
            <button
              type="button"
              onClick={() => void copyPublicReference()}
              aria-label={referenceCopied ? "Booking reference copied" : "Copy booking reference"}
              className={`ml-3 sm:ml-5 lg:ml-7 inline-flex shrink-0 items-center justify-center rounded-md border px-3 text-sm font-medium leading-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B] ${referenceCopied ? "border-[#278447] bg-[#278447] text-white" : "border-[#D9A87B] bg-transparent text-[#7A5B20]"}`}
              style={{ minHeight: 30, height: 30, paddingTop: 0, paddingBottom: 0 }}
            >
              {referenceCopied ? "Copied ✓" : "Copy"}
            </button>
          )}
        </div>
        {stage === 5 && <p>{view?.amountPaise === 0 ? "Your free booking is saved. No payment is required; your appointment still needs confirmation." : "Your booking is saved. The 30-day payment window began when you saved it. Refreshing does not extend the deadline. A submitted UTR awaits independent bank verification."}</p>}
        {error && (
          <p role="alert" className="payment-error">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {busy && (
          <p role="status">Checking the secure booking payment service…</p>
        )}
        {!view && (
          <button type="button" disabled={busy} onClick={() => void refresh()}>
            Retry payment status check
          </button>
        )}

        {missing && (
          <button type="button" onClick={onMissingBooking}>
            Return to booking details — keep the original submission key
          </button>
        )}
        {!view && !busy && (
          <p>
            Payment status is unavailable. Retry the status check; do not pay
            again until the amount and destination can be verified.
          </p>
        )}
        {view && (
          <>
            {stage === 6 && (
              <section aria-label="Receipt and confirmation" className="payment-receipt-heading">
                <div className="payment-receipt-heading-row">
                  <h3>{receiptHeading}</h3>
                  <button type="button" disabled aria-label="Print receipt (coming soon)" title="Print layout coming soon" className="payment-receipt-print">
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6zM18 12h.01" />
                    </svg>
                    <span>Print</span>
                  </button>
                </div>
                <p>{receiptDescription}</p>
                {view.status === "verified" && view.receiptReady && (
                  <PaymentReceiptActions bookingId={bookingId} />
                )}
              </section>
            )}
            {stage === 6 ? (
              <div className="payment-receipt-service">
                <div><span className="payment-receipt-label">Service</span><strong>{view.serviceName}</strong></div>
                <div><span className="payment-receipt-label">Amount</span><strong>{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(view.amountPaise / 100)}</strong></div>
              </div>
            ) : (
              <>
              <h3>{view.serviceName}</h3>
              <p className="payment-amount">
              {new Intl.NumberFormat("en-IN", {
                style: "currency",
                currency: "INR",
              }).format(view.amountPaise / 100)}
            </p>
            <p className="payment-status" role="status">
              {view.status.replaceAll("_", " ").toUpperCase()}
            </p>
            <p>{view.message}</p>
              </>
            )}
            {stage === 5 && view.expiresAt && view.amountPaise > 0 && <p>Payment window deadline: {new Date(view.expiresAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST. Submitted claims remain available for review after this deadline.</p>}
            {stage === 5 && !paymentRevealed && !view.claim && ["ready", "rejected", "unconfigured"].includes(view.status) && (
              <div className="my-5">
                <button
                  type="button"
                  disabled={busy || view.status === "unconfigured" || view.status === "pending" || view.status === "expired" || view.status === "cancelled" || view.status === "refunded" || view.status === "review_required"}
                  onClick={async () => {
                    setError("");
                    if (view.amountPaise === 0 && view.status === "not_required") {
                      onStageChange(6);
                      return;
                    }
                    if (view.status === "verified" || view.claim) {
                      onStageChange(6);
                      return;
                    }
                    if (view.upiUri && view.merchant) {
                      setPaymentRevealed(true);
                      requestAnimationFrame(() => paymentInstructionsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
                      return;
                    }
                    if (view.status === "ready" || view.status === "rejected") {
                      void initialize();
                      return;
                    }
                    setError("Payment cannot be started in its current state. Refresh the status or contact support.");
                  }}
                  className="relative w-full min-h-14 overflow-hidden rounded-xl border border-[#9d793b] px-5 py-4 font-semibold text-[#231a0d] transition-colors duration-500 disabled:opacity-60"
                  style={{ background: "#e9d4a6" }}
                >
                  <span>{busy ? "Preparing payment…" : view.amountPaise === 0 ? "View Free Booking" : view.status === "verified" || view.claim ? "View acknowledgement" : "Continue to Payment"}</span>
                </button>
                {view.status === "unconfigured" && <p role="alert" className="mt-2 text-sm">Payment is not configured on this server. Your booking is saved; contact support before attempting payment.</p>}
                {view.status === "pending" && <p role="status" className="mt-2 text-sm">Your payment reference is awaiting review. You can view the acknowledgement below.</p>}
              </div>
            )}
            {stage === 5 && paymentRevealed && ["ready", "rejected"].includes(view.status) && (
              <>
                {!view.attemptId && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void initialize()}
                  >
                    Get secure UPI payment instructions
                  </button>
                )}
                {view.upiUri && view.merchant && (
                  <section
                    aria-label="Manual UPI payment instructions"
                    className="payment-instructions"
                    ref={paymentInstructionsRef}
                    tabIndex={-1}
                    style={{ scrollMarginTop: "5rem" }}
                  >
                    {view.qrAsset && (
                      <figure>
                        <img
                          src={`${import.meta.env.BASE_URL}${view.qrAsset}`}
                          width="224"
                          height="224"
                          alt="Google Pay UPI QR for exactly nine rupees to the displayed merchant"
                        />
                        <figcaption>
                          Scan with a UPI app. Check the merchant and exact
                          amount before approving.
                        </figcaption>
                      </figure>
                    )}
                    {!view.qrAsset && (
                      <p>
                        The existing ₹9 QR does not match this payment. Use the
                        exact-amount UPI link or enter the displayed merchant
                        and amount in your UPI app.
                      </p>
                    )}
                    <p>
                      Merchant: <strong>{view.merchant.name}</strong>
                    </p>
                    <p>
                      UPI ID:{" "}
                      <strong className="payment-reference">
                        {view.merchant.upiId}
                      </strong>
                    </p>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            view.merchant!.upiId,
                          );
                          setNotice(
                            "UPI ID copied. Verify the merchant and amount in your app.",
                          );
                        } catch {
                          setNotice(
                            "Copy is unavailable. Select and copy the displayed UPI ID manually.",
                          );
                        }
                      }}
                    >
                      Copy UPI ID
                    </button>
                    {isMobileDevice && <a
                      className="payment-upi-link"
                      href={view.upiUri}
                      onClick={() =>
                        setNotice(
                          "If no UPI app opens, copy the UPI ID and pay in your app, or scan a matching QR from another device. Cancelling or returning here does not confirm payment. Check your bank before retrying.",
                        )
                      }
                    >
                      Continue with UPI App
                    </a>}
                  </section>
                )}
              </>
            )}
            {stage === 5 &&
              paymentRevealed && view.attemptId &&
              ["ready", "rejected", "expired"].includes(view.status) && (
                <form onSubmit={submitClaim} className="payment-claim">
                  <h3>Already paid? Submit your payment reference</h3>
                  <p>Enter the transaction reference (UTR), not your UPI ID.</p>
                  <label>
                    Payment reference / UTR
                    <input
                      required
                      maxLength={64}
                      value={reference}
                      readOnly={!!claimOperation.current}
                      onChange={(e) => setReference(e.target.value)}
                      autoComplete="off"
                    />
                  </label>
                  <p>Payment date: <strong>{paymentDate}</strong> (India time). If you paid on a different date, use the correction option below before submitting.</p>
                  <details>
                    <summary>Paid on a different date?</summary>
                    <label>Actual bank payment date
                      <input type="date" required max={paymentBankToday()} value={paymentDate} readOnly={!!claimOperation.current} onChange={(e) => setPaymentDate(e.target.value)} />
                    </label>
                  </details>
                  <button
                    type="submit"
                    disabled={busy || !reference.trim() || !paymentDate}
                  >
                    {claimOperation.current
                      ? "Retry same payment claim"
                      : "Submit reference for verification"}
                  </button>
                  {claimOperation.current && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        claimOperation.current = null;
                        setNotice(
                          "Check refreshed status before correcting your reference.",
                        );
                      }}
                    >
                      Correct reference after checking status
                    </button>
                  )}
                </form>
              )}
            {view.claim && (
              <dl className={stage === 6 ? "payment-claim-summary payment-claim-summary-compact" : "payment-claim-summary"}>
                <dt>
                  {view.status === "verified"
                    ? "Verified transaction reference"
                    : "Submitted reference (unverified until reconciled)"}
                </dt>
                <dd>{view.claim.reference}</dd>
                <dt>Payment date</dt>
                <dd>{view.claim.paymentDate}</dd>
                <dt>Claim status</dt>
                <dd>
                  <span className="inline-flex items-center gap-2">
                    <span>{view.claim.status}</span>
                    {stage === 6 && view.claim.status.toLowerCase() === "pending" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void refresh()}
                        aria-label="Refresh pending claim status"
                        title="Refresh claim status"
                        className="payment-claim-refresh"
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={busy ? "animate-spin" : ""}>
                          <path d="M20 11a8 8 0 0 0-14.9-4M4 4v4h4M4 13a8 8 0 0 0 14.9 4M20 20v-4h-4" />
                        </svg>
                      </button>
                    )}
                  </span>
                </dd>
              </dl>
            )}
            {stage === 6 && !paymentVerified && view.amountPaise > 0 && (
              <p className="payment-receipt-disclaimer">This acknowledgement is not a paid receipt. Appointment confirmation is separate.</p>
            )}
            {stage === 5 && (view.status === "verified" || view.status === "not_required" || !!view.claim) && (
              <button type="button" onClick={() => onStageChange(6)}>
                View{" "}
                {view.status === "verified" ? "receipt" : "acknowledgement"}
              </button>
            )}
          </>
        )}
      </div>
      {view && (
        <aside className="payment-summary">
          <details
            open={summaryOpen}
            onToggle={(event) => setSummaryOpen(event.currentTarget.open)}
          >
            <summary>Booking Summary</summary>
            <dl>
              <dt>Service</dt>
              <dd>{view.serviceName}</dd>
              <dt>
                {view.status === "verified" ? "Amount paid" : "Amount payable"}
              </dt>
              <dd>₹{(view.amountPaise / 100).toFixed(2)}</dd>
              <dt>Payment</dt>
              <dd>{view.status.replaceAll("_", " ")}</dd>
              <dt>Preferred appointment (subject to confirmation)</dt>
              <dd>{view.preferredDate} · {view.preferredTime} {view.timezone}</dd>
              <dt>Appointment</dt>
              <dd>{view.appointmentStatus.replaceAll("_", " ")}</dd>
            </dl>
            <p>
              Keep your booking reference. Do not send passwords, OTPs, PINs or
              bank credentials.
            </p>
          </details>
        </aside>
      )}
    </div>
  );
}
