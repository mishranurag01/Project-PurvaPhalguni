import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EXISTING_UPI_QR,
  qrMatches,
  upiPaymentUri,
} from "../../../shared/bookingPayment";
export function merchantConfiguration() {
  const upiId = process.env.BOOKING_UPI_ID?.trim() || "";
  const name = process.env.BOOKING_UPI_MERCHANT_NAME?.trim() || "";
  if (!upiId || !name) return null;
  try {
    upiPaymentUri({ upiId, name }, 900, "configurationcheck");
    return { upiId, name };
  } catch {
    return null;
  }
}
export function existingQrFor(
  amountPaise: number,
  merchant: ReturnType<typeof merchantConfiguration>,
): string | null {
  if (!qrMatches(amountPaise, merchant)) return null;
  for (const path of [
    new URL("../../../../public/vision-astrology-9-upi.svg", import.meta.url),
    resolve(process.cwd(), "public", EXISTING_UPI_QR.asset),
    resolve(process.cwd(), "dist", EXISTING_UPI_QR.asset),
  ]) {
    try {
      if (
        createHash("sha256").update(readFileSync(path)).digest("hex") ===
        EXISTING_UPI_QR.sha256
      )
        return EXISTING_UPI_QR.asset;
    } catch {}
  }
  return null;
}
