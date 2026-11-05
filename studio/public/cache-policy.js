/** Exact public build allowlist; not a URL-prefix or runtime-data cache. */
export function publicAssetRequest(request, origin, assets) {
  const url = new URL(request.url);
  return (
    request.method === "GET" &&
    url.origin === origin &&
    !url.search &&
    !request.headers.has("authorization") &&
    assets.includes(url.pathname) &&
    url.pathname !== "/" &&
    url.pathname !== "/index.html" &&
    !url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/__/")
  );
}
export function cacheableResponse(response) {
  return (
    response.status === 200 &&
    response.type !== "opaque" &&
    !response.redirected &&
    !/no-store|private/i.test(response.headers.get("cache-control") || "")
  );
}
