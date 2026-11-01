import { PracticeStore } from "./store";
/** Public projection only; private administrative datasets are never returned here. */
export function subscribeAdminPublic(onError?: (error: Error) => void) {
  let active = true;
  let busy = false;
  const refresh = async () => {
    if (busy || !active || document.visibilityState === "hidden") return;
    busy = true;
    try {
      const response = await fetch("/api/administration-public", {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 503 || response.status === 404) return; // Backend may not yet be enabled.
      if (!response.ok)
        throw new Error("Public administration refresh failed.");
      const data = await response.json();
      if (active && !PracticeStore.hasAdministrationConnection) {
        if (data.settings)
          PracticeStore.hydrateAdministration("settings", data.settings);
        if (data.services)
          PracticeStore.hydrateAdministration("services", data.services);
        if (data.reviews)
          PracticeStore.hydrateAdministration("reviews", data.reviews);
      }
    } catch (error) {
      if (active) onError?.(error as Error);
    } finally {
      busy = false;
    }
  };
  void refresh();
  const interval = setInterval(() => void refresh(), 5000);
  window.addEventListener("focus", refresh);
  return () => {
    active = false;
    clearInterval(interval);
    window.removeEventListener("focus", refresh);
  };
}
