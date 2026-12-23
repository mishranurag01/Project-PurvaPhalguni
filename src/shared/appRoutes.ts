/** Resolve existing product routes on initial load and history navigation alike. */
export function resolveAppRoute(pathname: string, basePath = "/"): string {
  let path = pathname;
  const base = basePath.replace(/\/$/, "");
  if (base && (path === base || path.startsWith(base + "/")))
    path = path.slice(base.length) || "/";
  path = path.replace(/\/+$/, "") || "/";
  if (/^\/ayurveda\/(kapha|pitta|vata)$/.test(path) || path === "/ram-shalaka")
    return path;
  if (path === "/") return "/";
  if (path === "/auth/action") return "/auth/action";
  if (path === "/policy") return "/policy";
  if (path === "/policy/privacy") return "/privacy-policy";
  if (path === "/policy/terms") return "/terms-and-conditions";
  if (["/about", "/astrologers-corner", "/feedback", "/login", "/client", "/admin", "/affiliate", "/privacy-policy", "/refund-policy", "/terms-and-conditions", "/medical-disclaimer", "/audio-library", "/gallery", "/wishlist"].includes(path)) return path;
  if (path === "/affiliated") return "/affiliate";
  return "/404";
}

/** Exact static-host rewrites: never include API, asset or unknown paths. */
export const PUBLIC_APP_PATHS = ["/auth/action", "/about", "/astrologers-corner", "/feedback", "/login", "/policy", "/policy/privacy", "/policy/terms",
  "/privacy-policy", "/refund-policy", "/terms-and-conditions", "/medical-disclaimer", "/audio-library", "/gallery", "/wishlist",
  "/client", "/affiliate", "/affiliated", "/admin", "/ram-shalaka",
  "/ayurveda/kapha", "/ayurveda/pitta", "/ayurveda/vata"] as const;
/**
 * Cloudflare Pages normalises an `/index.html` destination into a permanent 308
 * to `/`, so rewriting there sends every nested route back to the homepage.
 * Rewrite to `/`, which serves the SPA entry point and keeps the requested URL.
 */
export function cloudflareAppRedirects() {
  return PUBLIC_APP_PATHS.flatMap(path => [path + " / 200", path + "/ / 200"]).join("\n") + "\n";
}
