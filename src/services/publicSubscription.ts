export const PUBLIC_RESOURCES = ['settings', 'services', 'reviews'] as const;
export type PublicResource = typeof PUBLIC_RESOURCES[number];
export interface PublicFeed {
  listen: (key: PublicResource, next: (value: unknown, serverMissing?: boolean) => void, error: () => void) => () => void;
  apply: (key: PublicResource, value: any) => void;
  fallback: () => Promise<Partial<Record<PublicResource, unknown>>>;
}
/** One startup deadline, no polling; no API call with complete publications. */
export function subscribePublicReadModel(feed: PublicFeed, scheduleFallback = (callback: () => void) => {
  const timer = setTimeout(callback, 5000);
  return () => clearTimeout(timer);
}, resources: readonly PublicResource[] = PUBLIC_RESOURCES) {
  let active = true, fallback: Promise<void> | undefined;
  let stopFallback = () => {};
  const known = new Set<PublicResource>();
  const refresh = () => {
    if (!active || fallback || known.size === resources.length) return;
    fallback = feed.fallback().then(data => {
      if (active) for (const key of resources)
        if (!known.has(key) && data[key] !== undefined) feed.apply(key, data[key]);
    }).catch(() => {});
  };
  const stops = resources.map(key => feed.listen(key, (value, serverMissing) => {
    if (!active) return;
    if (value !== undefined) { known.add(key); feed.apply(key, value); if (known.size === resources.length) stopFallback(); }
    else if (serverMissing) { known.delete(key); refresh(); }
  }, refresh));
  // Transient SDK transport failures retry internally without calling onError.
  // One startup deadline preserves the API fallback without recurring polling.
  if (known.size < resources.length) stopFallback = scheduleFallback(refresh);
  return () => { active = false; stopFallback(); stops.forEach(stop => stop()); };
}
