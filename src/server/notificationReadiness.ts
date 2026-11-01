/** Offline configuration assessment only. Never authenticates, sends, or returns secrets. */
export function notificationReadiness(
  env: Record<string, string | undefined>,
  projectId: string,
) {
  let vapidValid = false;
  try {
    const bytes = Buffer.from(env.VITE_STUDIO_VAPID_KEY || "", "base64url");
    vapidValid = bytes.length === 65 && bytes[0] === 4;
  } catch {}
  return {
    projectId,
    workerProjectMatches: env.FIREBASE_PROJECT_ID === projectId,
    publicVapidKeyConfigured: vapidValid,
    serverCredentialDeclared: Boolean(
      env.GOOGLE_APPLICATION_CREDENTIALS || env.FIREBASE_SERVICE_ACCOUNT_JSON,
    ),
    runtimeIdentityMayBeAvailable:
      "Owner must verify ADC/workload identity on the actual host; declaration does not verify credentials.",
    runtimeVerified: false,
    fcmApiAndIamVerified: false,
    consoleAndDomainVerified: false,
    activationTimestampConfigured:
      !!env.NOTIFICATION_DELIVERY_START_AT &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(
        env.NOTIFICATION_DELIVERY_START_AT,
      ) &&
      Number.isFinite(Date.parse(env.NOTIFICATION_DELIVERY_START_AT)),
    liveDeliveryFlagEnabled: env.NOTIFICATION_DELIVERY_ENABLED === "true",
    deviceRegistrationVerified: false,
    backendEventProcessingVerified: false,
    fcmAcceptanceVerified: false,
    androidDisplayVerified: false,
    emailDeliveryEnabled: false,
  };
}
