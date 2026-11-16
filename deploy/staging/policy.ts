/** Shared by the edge proxy and dedicated Node entry; no provider credentials. */
export const BODY_LIMIT = 1024 * 1024;
const rules: [RegExp, string[]][] = [
  [/^\/api\/messages$/, ["GET"]],
  [/^\/api\/messages\/[\w-]{1,128}$/, ["GET", "POST"]],
  [/^\/api\/client-profile$/, ["GET", "PATCH"]],
  [/^\/api\/(administration-public|settings|services)$/, ["GET", "HEAD"]],
  [/^\/api\/bookings$/, ["POST"]],
  [/^\/api\/bookings\/draft$/, ["GET", "PUT"]],
  [/^\/api\/bookings\/payment-requests$/, ["GET"]],
  [/^\/api\/bookings\/[a-zA-Z0-9_-]{1,128}\/payment$/, ["GET"]],
  [/^\/api\/bookings\/[a-zA-Z0-9_-]{1,128}\/payment\/(initiate|claim)$/, ["POST"]],
  [/^\/api\/bookings\/[a-zA-Z0-9_-]{1,128}\/payment-receipt$/, ["GET"]],
  [/^\/api\/studio\/session$/, ["GET", "HEAD"]],
  [/^\/api\/studio\/templates$/, ["GET", "HEAD"]],
  [/^\/api\/studio\/templates\/[a-zA-Z0-9_-]{1,128}$/, ["PUT"]],
  [/^\/api\/studio\/notifications\/[a-zA-Z0-9_-]{1,128}\/read$/, ["PATCH"]],
  [
    /^\/api\/studio\/bookings\/[a-zA-Z0-9_-]{1,128}\/(actions|manual-upi|confirm)$/,
    ["POST"],
  ],
  [
    /^\/api\/studio\/bookings\/[a-zA-Z0-9_-]{1,128}\/payment-review$/,
    ["GET", "HEAD"],
  ],
  [/^\/api\/studio\/slots$/, ["GET", "HEAD", "POST"]],
  [/^\/api\/studio\/administration$/, ["GET", "HEAD"]],
  [/^\/api\/studio\/administration\/[a-zA-Z0-9_-]{1,128}$/, ["PUT"]],
  [
    /^\/api\/studio\/administration\/affiliates\/[a-zA-Z0-9_-]{1,128}\/remove$/,
    ["POST"],
  ],
  [/^\/api\/studio\/administration\/events$/, ["POST"]],
  [/^\/api\/studio\/notification-devices$/, ["PUT"]],
  [
    /^\/api\/studio\/notification-devices\/(status|diagnostics|preferences)$/,
    ["GET", "HEAD"],
  ],
  [/^\/api\/studio\/notification-devices\/preferences$/, ["PUT"]],
];
export function stagingRoute(path: string, method: string) {
  return rules.some(
    ([pattern, methods]) => pattern.test(path) && methods.includes(method),
  );
}
export function httpsOrigin(value: string) {
  const url = new URL(value);
  // Public DNS names only. Private networks, loopback and URL credentials are invalid.
  if (
    url.protocol !== "https:" ||
    url.origin !== value ||
    url.port ||
    !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(url.hostname) ||
    /(?:^|\.)(?:localhost|local|internal|test|invalid)$/i.test(url.hostname)
  )
    throw new Error("An exact public HTTPS origin is required.");
  return value;
}
export function stagingOrigins(raw: string, allowSingle = false) {
  const origins = raw.split(",").map(httpsOrigin);
  const approvedThree = origins.length === 3 &&
    ["https://test.purvaphalguni.com", "https://studio-purvaphalguni.pages.dev", "https://studio.purvaphalguni.com"].every(origin => origins.includes(origin));
  if (
    (!approvedThree && origins.length !== 2 && !(allowSingle && origins.length === 1)) ||
    new Set(origins).size !== origins.length ||
    origins.some(productionOrigin)
  )
    throw new Error("Two approved staging origins or the exact three-owner-approved origins are required.");
  return origins;
}
export function productionOrigin(origin: string) {
  // Owner-verified staging host only; all other protected subdomains stay denied.
  if (origin === 'https://test.purvaphalguni.com' || origin === 'https://studio.purvaphalguni.com') return false;
  const hostname = new URL(origin).hostname;
  return (
    /(?:^|\.)purvaphalguni\.com$/.test(hostname) ||
    hostname === "purvaphalguni-test.pages.dev"
  );
}
