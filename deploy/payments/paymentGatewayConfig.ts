/**
 * Production deployment shape for the dedicated Cashfree payment Worker.
 * Only non-secret settings live here. Cashfree and Firebase credentials are
 * provisioned as encrypted Cloudflare Worker secrets, never committed.
 */
export function paymentGatewayWorkerConfig() {
  return {
    name: "purvaphalguni-payment-gateway",
    main: "worker.mjs",
    compatibility_date: "2026-11-02",
    workers_dev: true,
    preview_urls: false,
    routes: [],
    observability: {
      enabled: true,
      head_sampling_rate: 1,
      redact_query_string: false,
      logs: {
        enabled: true,
        head_sampling_rate: 1,
        persist: true,
        invocation_logs: true,
      },
      traces: {
        enabled: true,
        head_sampling_rate: 1,
        persist: true,
      },
    },
    vars: {
      PAYMENT_GATEWAY_MODE: "production",
      // Explicit owner acknowledgement required by the production fail-closed guard.
      PAYMENT_GATEWAY_LIVE_ACK: "enabled",
      PAYMENT_GATEWAY_API_ORIGIN: "https://api.cashfree.com",
      PAYMENT_GATEWAY_API_VERSION: "2025-01-01",
      PAYMENT_GATEWAY_PUBLIC_ORIGIN: "https://purvaphalguni-payment-gateway.purvaphalguni01.workers.dev",
      PAYMENT_GATEWAY_RETURN_URL: "https://purvaphalguni.com/",
      PAYMENT_GATEWAY_ALLOWED_ORIGINS: "https://purvaphalguni-production.pages.dev,https://purvaphalguni-studio-production-live.pages.dev,https://purvaphalguni.com,https://studio.purvaphalguni.com",
      FIREBASE_PROJECT_ID: "purvaphalguni-production",
      // Set the dedicated production service-account email as a Worker variable.
      // An empty value keeps the gateway fail-closed until credentials are installed.
      FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL?.trim() || "",
      PAYMENT_GATEWAY_USER_DAILY_LIMIT: "5",
      PAYMENT_GATEWAY_IP_DAILY_LIMIT: "20",
      PAYMENT_GATEWAY_COOLDOWN_SECONDS: "15",
      PAYMENT_GATEWAY_ORDER_TTL_MINUTES: "30",
      PAYMENT_GATEWAY_MAX_AMOUNT_PAISE: "10000000",
    },
  } as const;
}
