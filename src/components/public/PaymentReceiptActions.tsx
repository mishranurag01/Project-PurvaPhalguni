import React, { useState } from "react";
import { auth } from "../../services/firebase";
/** Both actions fetch an owner-authorized, freshly verified server receipt. */
export function PaymentReceiptActions({ bookingId }: { bookingId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const openReceipt = async (format: "pdf" | "html") => {
    if (busy || !auth.currentUser) return;
    setBusy(true);
    setError("");
    // Open synchronously from the user gesture; no token or private data enters a URL.
    const printWindow = format === "html" ? window.open("", "_blank") : null;
    if (printWindow) printWindow.opener = null;
    try {
      if (format === "html" && !printWindow)
        throw new Error("Allow popups to print your verified payment receipt.");
      const token = await auth.currentUser.getIdToken();
      const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
      const response = await fetch(
        `${base}/api/bookings/${encodeURIComponent(bookingId)}/payment-receipt?format=${format}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: AbortSignal.timeout(20000),
        },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.error || "Verified payment receipt is unavailable.",
        );
      }
      const expectedType = format === "pdf" ? "application/pdf" : "text/html";
      if (
        response.headers.get("X-Purva-Receipt") !== "verified-v1" ||
        response.headers.get("Content-Type")?.split(";")[0] !== expectedType
      ) {
        throw new Error(
          "The server did not return a verified payment receipt.",
        );
      }
      if (format === "pdf") {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = "PurvaPhalguni-payment-receipt.pdf";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      } else if (printWindow) {
        const html = await response.text();
        if (printWindow.closed)
          throw new Error("The receipt print window was closed. Try again.");
        printWindow.document.open();
        printWindow.onload = () => {
          printWindow.focus();
          printWindow.print();
        };
        printWindow.document.write(html);
        printWindow.document.close();
      }
    } catch (e) {
      printWindow?.close();
      setError(e instanceof Error ? e.message : "Receipt unavailable.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void openReceipt("pdf")}
          className="min-h-11 rounded-xl border border-[#D9A87B] bg-white px-4 text-sm text-[#303030] disabled:opacity-50"
        >
          Download payment receipt PDF
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void openReceipt("html")}
          className="min-h-11 rounded-xl border border-[#D9A87B] bg-white px-4 text-sm text-[#303030] disabled:opacity-50"
        >
          Print payment receipt
        </button>
      </div>
      {busy && (
        <p role="status" className="text-xs">
          Checking payment evidence…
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
