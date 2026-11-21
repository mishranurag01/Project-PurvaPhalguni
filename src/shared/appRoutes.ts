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
  if (["/policy", "/policy/privacy", "/policy/terms"].includes(path)) return "/policy";
  if (["/about", "/feedback", "/login", "/client", "/admin", "/affiliate", "/privacy-policy", "/refund-policy", "/terms-and-conditions", "/audio-library", "/gallery", "/wishlist"].includes(path)) return path;
  if (path === "/affiliated") return "/affiliate";
  return "/404";
}

/** Exact static-host rewrites: never include API, asset or unknown paths. */
export const PUBLIC_APP_PATHS = ["/about", "/feedback", "/login", "/policy", "/policy/privacy", "/policy/terms",
  "/privacy-policy", "/refund-policy", "/terms-and-conditions", "/audio-library", "/gallery", "/wishlist",
  "/client", "/affiliate", "/affiliated", "/admin", "/ram-shalaka",
  "/ayurveda/kapha", "/ayurveda/pitta", "/ayurveda/vata"] as const;
export function cloudflareAppRedirects() {
  return PUBLIC_APP_PATHS.flatMap(path => [path + " /index.html 200", path + "/ /index.html 200"]).join("\n") + "\n";
}
