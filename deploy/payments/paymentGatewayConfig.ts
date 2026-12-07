/**
 * Test deployment shape for the dedicated payment Worker. It uses the
 * account's workers.dev hostname because the connected Cloudflare account
 * does not currently have the purvaphalguni.com zone attached. No credentials
 * or secrets are committed; the Worker remains sandbox-only.
 */
export function paymentGatewayWorkerConfig() {
  return {
    name: "purvaphalguni-payment-gateway",
    main: "worker.mjs",
    compatibility_date: "2026-11-02",
    workers_dev: true,
    preview_urls: false,
    routes: [],
    observability: { enabled: true },
    vars: {
      // Non-secret settings only. Secrets are set as encrypted Worker secrets.
      PAYMENT_GATEWAY_MODE: "sandbox",
      PAYMENT_GATEWAY_API_ORIGIN: "https://sandbox.cashfree.com",
      PAYMENT_GATEWAY_API_VERSION: "2025-01-01",
      PAYMENT_GATEWAY_PUBLIC_ORIGIN: "https://purvaphalguni-payment-gateway.mishranurag01.workers.dev",
      PAYMENT_GATEWAY_RETURN_URL: "https://test.purvaphalguni.com/",
      PAYMENT_GATEWAY_ALLOWED_ORIGINS: "https://test.purvaphalguni.com",
      PAYMENT_GATEWAY_KEY_ID: "TEST11383874103d19259757139cc10847838311",
      FIREBASE_PROJECT_ID: "purvaphalguni092",
      FIREBASE_CLIENT_EMAIL: "purvaphalguni-payment-worker@purvaphalguni092.iam.gserviceaccount.com",
      PAYMENT_GATEWAY_USER_DAILY_LIMIT: "5",
      PAYMENT_GATEWAY_IP_DAILY_LIMIT: "20",
      PAYMENT_GATEWAY_COOLDOWN_SECONDS: "15",
      PAYMENT_GATEWAY_ORDER_TTL_MINUTES: "30",
      PAYMENT_GATEWAY_MAX_AMOUNT_PAISE: "10000000",
    },
  } as const;
}
