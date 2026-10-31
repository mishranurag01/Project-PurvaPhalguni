/** Resolve existing product routes on initial load and history navigation alike. */
export function resolveAppRoute(pathname: string, basePath = "/"): string {
  let path = pathname;
  const base = basePath.replace(/\/$/, "");
  if (base && (path === base || path.startsWith(base + "/")))
    path = path.slice(base.length) || "/";
  path = path.replace(/\/+$/, "") || "/";
  if (/^\/ayurveda\/(kapha|pitta|vata)$/.test(path) || path === "/ram-shalaka")
    return path;
  // Preserve the existing legacy portal/policy route normalization.
  if (path.startsWith("/login")) return "/login";
  if (path.startsWith("/policy")) return "/policy";
  if (path.startsWith("/client")) return "/client";
  if (path.startsWith("/affiliate") || path.startsWith("/affiliated"))
    return "/affiliate";
  if (path.startsWith("/admin")) return "/admin";
  return "/";
}
