import React, { useEffect, useRef, useState } from "react";
import { verifiedPaymentReceiptAvailable } from "../../../shared/bookingPayment";
import type { BookingPaymentView } from "../../../shared/bookingPayment";
import {
  CustomerPaymentError,
  loadCustomerPayment,
} from "../../../services/studio/customerPayments";
import { PaymentReceiptActions } from "../PaymentReceiptActions";
import {
  PaymentGatewayClientError,
  forgetIdempotencyKey,
  gatewaySession,
  isTerminalSession,
  paymentGatewayConfigured,
  rememberGatewayOrder,
  rememberedGatewayOrder,
  startGatewayCheckout,
  verifyGatewaySession,
} from "../../../services/payments/paymentGateway";
/**
 * Payment stage. Every status shown here comes from the booking service and
 * the payment Worker's verified records; the browser cannot record a payment
 * reference or mark a booking paid.
 */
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
    [busy, setBusy] = useState(true),
    [notice, setNotice] = useState("");
  const [lastPublicReference, setLastPublicReference] = useState(issuedPublicReference || "");
  const [gatewayBusy, setGatewayBusy] = useState(false);
  const [gatewayNotice, setGatewayNotice] = useState("");
  const [referenceCopied, setReferenceCopied] = useState(false);
  const [missing, setMissing] = useState(false);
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
  const paymentVerified = view?.status === "verified";
  const appointmentConfirmed = ["confirmed", "scheduled"].includes(view?.appointmentStatus?.toLowerCase() || "");
  const gatewayLive = paymentGatewayConfigured();
  // The provider cannot be paid after the deadline, so a response that still
  // says "pending" past it must not offer checkout. An order already handed to
  // the provider keeps its own verdict.
  const paymentWindowClosed = Boolean(
    view &&
      view.status === "pending" &&
      !view.gateway &&
      Number.isFinite(Date.parse(view.expiresAt)) &&
      Date.parse(view.expiresAt) <= Date.now(),
  );
  const freeOfCharge = view?.status === "not_required" && view.amountPaise === 0;
  const heading = appointmentConfirmed && (paymentVerified || view?.status === "not_required")
    ? "Booking confirmed"
    : paymentVerified
      ? "Payment verified"
      : freeOfCharge
        ? "Free booking saved"
        : view?.status === "not_required"
          ? "Booking received"
          : paymentWindowClosed ||
              ["failed", "rejected", "review_required", "expired", "refunded"].includes(view?.status || "")
            ? "Payment requires attention"
            : view?.status === "cancelled"
              ? "Booking cancelled"
              : "Payment pending";
  const running = useRef(false);
  // The Worker owns the gateway verdict, so the online journey never needs the
  // booking service: a remembered order can report its state on its own.
  const gatewayFallback = async (): Promise<string> => {
    if (!gatewayLive) return "";
    let orderId = "";
    try { orderId = rememberedGatewayOrder(bookingId); } catch { orderId = ""; }
    if (!orderId) return "";
    try {
      const session = await gatewaySession(orderId);
      if (isTerminalSession(session.status)) forgetIdempotencyKey(bookingId);
      return session.status === "paid"
        ? "Payment confirmed by the payment gateway. Booking details will refresh when the booking service is reachable."
        : `Payment gateway status: ${session.status.replaceAll("_", " ")}. Booking details will refresh when the booking service is reachable.`;
    } catch (gatewayError) {
      return gatewayError instanceof PaymentGatewayClientError
        ? gatewayError.message
        : "";
    }
  };
  const refresh = async (quiet = false) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await loadCustomerPayment(bookingId);
      setMissing(false);
      applyView(result);
      if (result.bookingId !== bookingId) onBookingResolved(result.bookingId, result.publicReference);
      if (result.status === "verified" || result.status === "not_required") onStageChange(6);
    } catch (e) {
      const gateway = await gatewayFallback();
      if (gateway) {
        setMissing(false);
        setGatewayNotice(gateway);
      } else if (quiet) {
        setGatewayNotice(
          "Payment status comes from the payment gateway. Booking details will refresh when the booking service is reachable.",
        );
      } else {
        setView(null);
        setMissing(e instanceof CustomerPaymentError && e.status === 404);
        setError(e instanceof Error ? e.message : "Could not check payment.");
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  useEffect(() => {
    setView(null);
    setGatewayNotice("");
    void refresh();
  }, [bookingId]);
  // Returning from hosted checkout never confirms by itself: the Worker
  // independently verifies the provider payment before the booking changes.
  useEffect(() => {
    if (!gatewayLive) return;
    let orderId =
      new URLSearchParams(window.location.search).get("paymentOrder") || "";
    try {
      orderId = orderId || sessionStorage.getItem("pf_gateway_order") || "";
    } catch {
      /* storage disabled */
    }
    if (!/^pg_[A-Za-z0-9_-]{16,64}$/.test(orderId)) return;
    try {
      sessionStorage.removeItem("pf_gateway_order");
    } catch {
      /* storage disabled */
    }
    const url = new URL(window.location.href);
    if (url.searchParams.has("paymentOrder")) {
      url.searchParams.delete("paymentOrder");
      window.history.replaceState({}, "", url.toString());
    }
    let cancelled = false;
    setGatewayBusy(true);
    setGatewayNotice("Checking your payment with the provider…");
    verifyGatewaySession(orderId)
      .then((session) => {
        if (cancelled) return;
        if (isTerminalSession(session.status)) forgetIdempotencyKey(bookingId);
        setGatewayNotice(
          session.status === "paid"
            ? "Payment confirmed by the provider. Booking status refreshes after server verification."
            : "The provider has not confirmed this payment yet. Check the status before trying again.",
        );
        return refresh(session.status === "paid");
      })
      .catch((e) => {
        if (!cancelled)
          setGatewayNotice(
            e instanceof PaymentGatewayClientError
              ? e.message
              : "Could not verify the payment.",
          );
      })
      .finally(() => {
        if (!cancelled) setGatewayBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookingId]);
  const startOnlinePayment = async () => {
    setGatewayBusy(true);
    setError("");
    setGatewayNotice("");
    try {
      const session = await startGatewayCheckout(bookingId);
      if (!session.checkoutUrl) {
        setGatewayNotice(
          "Payment setup is still in progress. Wait a moment and try again.",
        );
        return;
      }
      if (isTerminalSession(session.status)) {
        // A dead session is never reused; the next click starts a new order.
        forgetIdempotencyKey(bookingId);
        setGatewayNotice(
          "The previous payment attempt ended without payment. Start a new attempt.",
        );
        return;
      }
      rememberGatewayOrder(bookingId, session.orderId);
      try {
        sessionStorage.setItem("pf_gateway_order", session.orderId);
      } catch {
        /* storage disabled */
      }
      window.location.assign(session.checkoutUrl);
    } catch (e) {
      setGatewayNotice(
        e instanceof PaymentGatewayClientError
          ? e.message
          : "Online payment is not available right now. Nothing has been charged.",
      );
    } finally {
      setGatewayBusy(false);
    }
  };
  if (missing) {
    return (
      <div className="booking-payment-flow">
        <div className="booking-payment-main booking-payment-recovery">
          <h3>Booking not found on this account</h3>
          <p>Sign in with the account used for the booking, or recover it with your booking reference.</p>
          <button type="button" onClick={onMissingBooking}>Recover booking</button>
        </div>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="booking-payment-flow" aria-busy={busy}>
        <div className="booking-payment-main">
          <div className="payment-reference flex flex-wrap items-center gap-y-1">
            <span>Booking reference</span>
            <strong>{publicReference || "—"}</strong>
            {publicReference && (
              <button type="button" onClick={() => void copyPublicReference()}>
                {referenceCopied ? "Copied" : "Copy"}
              </button>
            )}
          </div>
          <h3>Payment status</h3>
          {error ? (
            <>
              <p role="alert" className="payment-error">{error}</p>
              <button type="button" disabled={busy} onClick={() => void refresh()}>
                {busy ? "Checking…" : "Refresh payment status"}
              </button>
            </>
          ) : (
            <>
              <p className="payment-status">Checking your payment status with the booking service…</p>
              {gatewayNotice && <p role="status" className="payment-status">{gatewayNotice}</p>}
            </>
          )}
        </div>
      </div>
    );
  }
  const status = paymentWindowClosed ? "expired" : view.status;
  const details = [
    ["Service", view.serviceName],
    ["Amount", `${(view.amountPaise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" })}`],
    ["Appointment", `${view.preferredDate} · ${view.preferredTime} (${view.timezone})`],
    ["Booking reference", publicReference || "Assigned on first confirmation"],
  ] as const;
  return (
    <div className="booking-payment-flow">
      <div className="booking-payment-main">
        <div className="payment-reference flex flex-wrap items-center gap-y-1">
          <span>Booking reference</span>
          <strong>{publicReference || "—"}</strong>
          {publicReference && (
            <button type="button" onClick={() => void copyPublicReference()}>
              {referenceCopied ? "Copied" : "Copy"}
            </button>
          )}
        </div>
        <h3>{heading}</h3>
        <p className="payment-status" role="status">
          {status === "expired"
            ? "The payment window for this booking has closed. Contact the administrator to reopen payment."
            : view.message}
        </p>
        {gatewayNotice && <p role="status" className="payment-status">{gatewayNotice}</p>}
        {error && <p role="alert" className="payment-error">{error}</p>}
        {notice && <p role="status" className="payment-status">{notice}</p>}

        {status === "pending" && view.amountPaise > 0 && (
          gatewayLive ? (
            <div className="payment-claim">
              <button type="button" disabled={gatewayBusy || busy} onClick={() => void startOnlinePayment()}>
                {gatewayBusy ? "Opening secure checkout…" : view.gateway ? "Start a new payment attempt" : "Pay securely online"}
              </button>
              <p className="payment-status">
                Checkout runs on the payment provider's secure page. This page confirms payment only after the
                provider verifies it on the server, so returning here earlier does not mark the booking paid.
              </p>
            </div>
          ) : (
            <>
              <p className="payment-status">
                Online checkout is not switched on in this environment yet. Your booking is saved and nothing has been
                charged. Payment will be requested through the secure payment provider once checkout is enabled, and the
                booking stays unconfirmed until that payment is verified on the server.
              </p>
              <p className="payment-status">
                No payment reference or screenshot is needed, and none is accepted: a payment is confirmed only by the
                provider's verified confirmation.
              </p>
            </>
          )
        )}
        {view.status === "failed" && (
          <>
            {gatewayLive ? (
              <button type="button" disabled={gatewayBusy || busy} onClick={() => void startOnlinePayment()}>
                {gatewayBusy ? "Opening secure checkout…" : "Try payment again"}
              </button>
            ) : (
              <p className="payment-status">
                Online checkout is not switched on in this environment. Nothing was charged; start a fresh attempt when
                it is enabled, or contact the administrator.
              </p>
            )}
          </>
        )}
        {["expired", "rejected", "review_required", "cancelled", "refunded"].includes(status) && (
          <p className="payment-status">
            Do not send a payment reference or screenshot. Contact the administrator with your booking reference to
            reopen payment or resolve the status.
          </p>
        )}

        <dl className="payment-summary">
          {details.map(([label, value]) => (
            <React.Fragment key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </React.Fragment>
          ))}
          <dt>Payment status</dt>
          <dd>{status.replaceAll("_", " ")}</dd>
        </dl>

        {view.legacyClaim && (
          <dl className="payment-claim-summary">
            <dt>Reference recorded under the retired UPI workflow</dt>
            <dd>{view.legacyClaim.reference}</dd>
            <dt>Payment date recorded</dt>
            <dd>{view.legacyClaim.paymentDate}</dd>
            <dt>Recorded status</dt>
            <dd>{view.legacyClaim.status}</dd>
          </dl>
        )}
        {view.legacyClaim && (
          <p className="payment-receipt-disclaimer">
            This record is kept from the retired manual UPI workflow for your records only. It cannot be edited or
            submitted again, and it does not confirm a booking on its own.
          </p>
        )}

        {stage === 5 && (
          <button
            type="button"
            disabled={gatewayBusy || busy}
            onClick={() => onStageChange(6)}
          >
            {view.status === "verified" || view.status === "not_required"
              ? "View acknowledgement"
              : "View booking acknowledgement"}
          </button>
        )}
        {stage === 5 && view.status === "pending" && (
          <button type="button" disabled={busy} onClick={() => void refresh()}>
            {busy ? "Checking…" : "Refresh payment status"}
          </button>
        )}

        {verifiedPaymentReceiptAvailable(view) && <PaymentReceiptActions bookingId={view.bookingId} />}
        {view.status === "verified" && !view.receiptReady && (
          <p className="payment-receipt-disclaimer">
            A paid receipt is not available yet. Payment is still verified; appointment confirmation is separate.
          </p>
        )}
        <p className="payment-receipt-disclaimer">
          This page is not itself a paid receipt. Appointment confirmation is separate and follows verified payment.
        </p>
      </div>
    </div>
  );
}
