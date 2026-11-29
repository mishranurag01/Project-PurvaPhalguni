import type { WorkerBindings } from "./types";

export type { WorkerBindings };

/**
 * Payment gateway Worker configuration. Every value is explicit; missing or
 * contradictory settings make the gateway unavailable instead of guessing.
 * Secrets arrive only as Worker secrets, never as committed vars.
 */
export type GatewayEnvironmentName = "sandbox" | "production";

export interface PaymentGatewayLimits {
  perUserDaily: number;
  perIpDaily: number;
  cooldownSeconds: number;
  orderTtlMinutes: number;
  maxAmountPaise: number;
}

export interface PaymentGatewayConfig {
  environment: GatewayEnvironmentName;
  apiOrigin: string;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  checkoutReturnUrl: string;
  allowedOrigins: string[];
  limits: PaymentGatewayLimits;
  firebase: {
    projectId: string;
    clientEmail: string;
    privateKey: string;
  };
}

const LIVE_API_HOSTS = new Set(["api.razorpay.com"]);
const PEM_MARKER = ["-----BEGIN", "PRIVATE KEY-----"].join(" ");

function positiveInt(
  raw: string | undefined,
  fallback: number,
  max: number,
): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  if (!/^\d+$/.test(raw.trim())) return Number.NaN;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 && value <= max
    ? value
    : Number.NaN;
}

function httpsOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (url.pathname !== "/" && url.pathname !== "") return null;
    if (url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function httpsUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** Returns null when the gateway is not fully and safely configured. */
export function paymentGatewayConfig(
  env: WorkerBindings,
): PaymentGatewayConfig | null {
  const mode = env.PAYMENT_GATEWAY_MODE;
  if (mode !== "sandbox" && mode !== "production") return null;
  if (mode === "production" && env.PAYMENT_GATEWAY_LIVE_ACK !== "enabled")
    return null;

  const apiOrigin = httpsOrigin(env.PAYMENT_GATEWAY_API_ORIGIN);
  const checkoutReturnUrl = httpsUrl(env.PAYMENT_GATEWAY_RETURN_URL);
  const keyId = env.PAYMENT_GATEWAY_KEY_ID?.trim();
  const keySecret = env.PAYMENT_GATEWAY_KEY_SECRET;
  const webhookSecret = env.PAYMENT_GATEWAY_WEBHOOK_SECRET;
  const projectId = env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();

  if (!apiOrigin || !checkoutReturnUrl) return null;
  if (!keyId || !keySecret || !webhookSecret) return null;
  if (!projectId || !clientEmail || !privateKey) return null;
  if (!privateKey.startsWith(PEM_MARKER) || privateKey.length < 200) return null;
  if (mode === "sandbox" && LIVE_API_HOSTS.has(new URL(apiOrigin).hostname))
    return null;

  const allowedOrigins = (env.PAYMENT_GATEWAY_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (allowedOrigins.length === 0) return null;
  const validOrigins = allowedOrigins
    .map(httpsOrigin)
    .filter((origin): origin is string => origin !== null);
  if (validOrigins.length !== allowedOrigins.length) return null;

  const limits: PaymentGatewayLimits = {
    perUserDaily: positiveInt(env.PAYMENT_GATEWAY_USER_DAILY_LIMIT, 5, 50),
    perIpDaily: positiveInt(env.PAYMENT_GATEWAY_IP_DAILY_LIMIT, 20, 500),
    cooldownSeconds: positiveInt(
      env.PAYMENT_GATEWAY_COOLDOWN_SECONDS,
      15,
      3600,
    ),
    orderTtlMinutes: positiveInt(env.PAYMENT_GATEWAY_ORDER_TTL_MINUTES, 30, 240),
    maxAmountPaise: positiveInt(
      env.PAYMENT_GATEWAY_MAX_AMOUNT_PAISE,
      10_000_000,
      100_000_000,
    ),
  };
  if (
    !Number.isFinite(limits.perUserDaily) ||
    !Number.isFinite(limits.perIpDaily) ||
    !Number.isFinite(limits.cooldownSeconds) ||
    !Number.isFinite(limits.orderTtlMinutes) ||
    !Number.isFinite(limits.maxAmountPaise)
  )
    return null;

  return {
    environment: mode,
    apiOrigin,
    keyId,
    keySecret,
    webhookSecret,
    checkoutReturnUrl,
    allowedOrigins: validOrigins,
    limits,
    firebase: { projectId, clientEmail, privateKey },
  };
}
