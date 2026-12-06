import React, { useState } from "react";
import { auth } from "../../services/firebase";

/**
 * One A4 document per booking, served by the backend from trusted payment and
 * booking records. Nothing here decides whether a payment succeeded: the label
 * is a hint, and the server's X-Purva-Document header states the real kind.
 */
type DocumentPayment = {
  status: string;
  receiptReady?: boolean;
  amountPaise: number;
};

export function bookingDocumentKind(payment: DocumentPayment): "paid" | "pending" | "free" {
  if (!payment || !Number.isFinite(payment.amountPaise)) return "pending";
  if (payment.amountPaise === 0) return "free";
  if (payment.status === "verified" && payment.receiptReady === true) return "paid";
  return "pending";
}

export function BookingDocumentActions({
  bookingId,
  payment,
}: {
  bookingId: string;
  payment: DocumentPayment;
}) {
  const kind = bookingDocumentKind(payment);
  const [busy, setBusy] = useState<"download" | "print" | null>(null);
  const [error, setError] = useState("");

  const openDocument = async (mode: "download" | "print") => {
    if (busy) return;
    if (!auth.currentUser) {
      setError("Sign in to retrieve your booking document.");
      return;
    }
    setBusy(mode);
    setError("");
    let printWindow: Window | null = null;
    if (mode === "print") {
      printWindow = window.open("", "_blank");
      if (printWindow) printWindow.opener = null;
      if (!printWindow) {
        setError("Allow popups to open the printable booking document.");
        setBusy(null);
        return;
      }
    }
    try {
      const token = await auth.currentUser.getIdToken();
      const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
      const response = await fetch(
        `${base}/api/bookings/${encodeURIComponent(bookingId)}/booking-document`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: AbortSignal.timeout(25000),
        },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Booking document is unavailable.");
      }
      const issuedKind = response.headers.get("X-Purva-Document");
      if (
        !["paid-v1", "pending-v1", "free-v1"].includes(String(issuedKind)) ||
        response.headers.get("Content-Type")?.split(";")[0] !== "application/pdf"
      ) {
        throw new Error("The server did not return a booking document.");
      }
      const url = URL.createObjectURL(await response.blob());
      if (mode === "print") {
        if (printWindow!.closed) throw new Error("The print window was closed. Try again.");
        printWindow!.location.href = url;
      } else {
        const link = document.createElement("a");
        link.href = url;
        link.download =
          issuedKind === "paid-v1"
            ? "PurvaPhalguni_booking_acknowledgement_and_receipt.pdf"
            : "PurvaPhalguni_booking_acknowledgement.pdf";
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      printWindow?.close();
      setError(e instanceof Error ? e.message : "Booking document unavailable.");
    } finally {
      setBusy(null);
    }
  };

  const label =
    kind === "paid"
      ? "Download acknowledgement & receipt"
      : "Download booking acknowledgement";
  const printLabel = kind === "paid" ? "Print receipt" : "Print acknowledgement";

  return (
    <div className="space-y-2">
      <div role="group" aria-label="Booking document actions" className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void openDocument("download")}
          aria-label={label}
          className="min-h-11 rounded-lg border border-[#D9A87B] bg-white px-4 text-sm text-[#303030] transition hover:bg-[#FAF6F1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#754515] disabled:opacity-50"
        >
          {busy === "download" ? "Preparing PDF…" : label}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void openDocument("print")}
          aria-label={printLabel}
          className="min-h-11 rounded-lg border border-[#D9A87B] bg-white px-4 text-sm text-[#303030] transition hover:bg-[#FAF6F1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#754515] disabled:opacity-50"
        >
          {busy === "print" ? "Opening…" : printLabel}
        </button>
      </div>
      {kind === "pending" && (
        <p role="note" className="text-xs text-[#6B5B4B]">
          Payment is not confirmed. This acknowledgement is not a payment receipt.
        </p>
      )}
      {kind === "free" && (
        <p role="note" className="text-xs text-[#6B5B4B]">
          No payment was required for this booking.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
