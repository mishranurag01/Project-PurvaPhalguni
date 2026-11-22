import React, { useState } from "react";
import { auth } from "../../services/firebase";
/** Both actions fetch an owner-authorized, freshly verified server receipt. */
export function PaymentReceiptActions({ bookingId }: { bookingId: string }) {
  const [busy, setBusy] = useState<"pdf" | "html" | null>(null);
  const [error, setError] = useState("");
  const openReceipt = async (format: "pdf" | "html") => {
    if (busy) return;
    if (!auth.currentUser) {
      setError("Sign in to retrieve your verified payment receipt.");
      return;
    }
    setBusy(format);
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
      setBusy(null);
    }
  };
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Verified payment receipt actions" className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void openReceipt("pdf")}
          aria-label="Download verified payment receipt PDF"
          className="min-h-11 rounded-lg border border-[#D9A87B] bg-white px-3 text-sm text-[#303030] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#754515] disabled:opacity-50"
        >
          {busy === "pdf" ? "Preparing PDF…" : "Download PDF"}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void openReceipt("html")}
          aria-label="Print verified payment receipt"
          className="min-h-11 rounded-lg border border-[#D9A87B] bg-white px-3 text-sm text-[#303030] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#754515] disabled:opacity-50"
        >
          {busy === "html" ? "Preparing print…" : "Print"}
        </button>
      </div>
      {busy && <p role="status" className="text-xs">Retrieving the verified payment receipt…</p>}
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
