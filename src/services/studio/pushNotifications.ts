import {
  requestPushRegistration,
  removePushRegistration,
  renewPushRegistration,
} from "../../shared/notificationPermission";
import {
  getMessaging,
  getToken,
  deleteToken,
  isSupported,
} from "firebase/messaging";
import { app, auth } from "../firebase";
import { studioRequest } from "./studioApi";
const MARKER = "pp-studio-push-opt-in-v2";
type DevicePreference = { uid: string; deviceId: string };
let currentToken = "";
let generation = 0;
let queue: Promise<unknown> = Promise.resolve();
let refreshedAt = 0;
function preference(): DevicePreference | null {
  try {
    return JSON.parse(localStorage.getItem(MARKER) || "null");
  } catch {
    return null;
  }
}
function serialize<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work, work);
  queue = result.catch(() => {});
  return result;
}
async function worker() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (
    !registration?.active ||
    !registration.active.scriptURL.endsWith("/sw.js")
  )
    throw new Error("Open the installed Studio to enable push.");
  return registration;
}
async function localState(enabled: boolean) {
  const registration = await navigator.serviceWorker.getRegistration("/");
  registration?.active?.postMessage({ type: "studio-push-state", enabled });
  if (!enabled)
    for (const notification of (await registration?.getNotifications()) || [])
      notification.close();
}
export async function enableStudioPush() {
  const version = generation;
  const uid = auth.currentUser?.uid;
  const key = import.meta.env.VITE_STUDIO_VAPID_KEY;
  if (!uid || !key || !(await isSupported()))
    throw new Error("Push is not configured or supported on this browser.");
  const registration = await worker();
  const permission = await Notification.requestPermission(); // only this explicit action may prompt
  return serialize(async () => {
    const old = preference();
    const device = {
      uid,
      deviceId: old?.uid === uid ? old.deviceId : crypto.randomUUID(),
    };
    const assertCurrent = () => {
      if (version !== generation || auth.currentUser?.uid !== uid)
        throw new Error("Administrator session changed.");
    };
    assertCurrent();
    currentToken = await requestPushRegistration({
      permission: async () => permission,
      token: () =>
        getToken(getMessaging(app), {
          vapidKey: key,
          serviceWorkerRegistration: registration,
        }),
      register: async (token) => {
        assertCurrent();
        await studioRequest("notification-devices", "PUT", {
          ...{ deviceId: device.deviceId },
          token,
          enabled: true,
        });
      },
      remove: () => deleteToken(getMessaging(app)).then(() => {}),
    });
    // Set marker even if sign-out started during the network call, so queued cleanup removes the device.
    localStorage.setItem(MARKER, JSON.stringify(device));
    assertCurrent();
    await localState(true);
    refreshedAt = Date.now();
  });
}
export async function disableStudioPush() {
  ++generation;
  refreshedAt = 0;
  // Immediate worker suppression while queued/network cleanup completes.
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator)
    await localState(false).catch(() => {});
  return serialize(async () => {
    const saved = preference();
    try {
      await removePushRegistration({
        unregister: async () => {
          if (saved && auth.currentUser?.uid === saved.uid)
            await studioRequest("notification-devices", "PUT", {
              deviceId: saved.deviceId,
              enabled: false,
            });
          else {
            if (
              !currentToken &&
              typeof Notification !== "undefined" &&
              Notification.permission === "granted" &&
              import.meta.env.VITE_STUDIO_VAPID_KEY &&
              (await isSupported())
            ) {
              const registration =
                await navigator.serviceWorker.getRegistration("/");
              if (
                registration?.active?.scriptURL.endsWith("/sw.js") &&
                (await registration.pushManager.getSubscription())
              )
                currentToken = await getToken(getMessaging(app), {
                  vapidKey: import.meta.env.VITE_STUDIO_VAPID_KEY,
                  serviceWorkerRegistration: registration,
                });
            }
            if (currentToken)
              await studioRequest("notification-devices", "PUT", {
                token: currentToken,
                enabled: false,
              });
          }
        },
        remove: async () => {
          currentToken = "";
          if (await isSupported()) await deleteToken(getMessaging(app));
        },
      });
    } finally {
      if (typeof localStorage !== "undefined") localStorage.removeItem(MARKER);
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator)
        await localState(false).catch(() => {});
    }
  });
}
/** No permission prompt; refresh only a previously opted-in, still-authorized device. */
export async function refreshStudioPush(uid: string, force = false) {
  const saved = preference();
  const version = generation;
  if (
    saved?.uid !== uid ||
    auth.currentUser?.uid !== uid ||
    (!force && Date.now() - refreshedAt < 15 * 60_000)
  )
    return;
  if (!import.meta.env.VITE_STUDIO_VAPID_KEY || !(await isSupported())) return;
  return serialize(async () => {
    const current = () =>
      version === generation &&
      auth.currentUser?.uid === uid &&
      preference()?.uid === uid;
    if (!current()) return;
    await renewPushRegistration({
      permission: () => Notification.permission,
      enabled: async () => {
        const status = await studioRequest<{
          enabled: boolean;
          renewable: boolean;
        }>(
          "notification-devices/status?deviceId=" +
            encodeURIComponent(saved.deviceId),
        );
        return status.enabled || status.renewable;
      },
      token: async () =>
        getToken(getMessaging(app), {
          vapidKey: import.meta.env.VITE_STUDIO_VAPID_KEY,
          serviceWorkerRegistration: await worker(),
        }),
      register: async (token) => {
        if (!current()) return;
        await studioRequest("notification-devices", "PUT", {
          deviceId: saved.deviceId,
          token,
          enabled: true,
          renewal: true,
        });
        if (!current()) return;
        currentToken = token;
        await localState(true);
      },
      remove: async () => {
        await localState(false);
        try {
          await studioRequest("notification-devices", "PUT", {
            deviceId: saved.deviceId,
            enabled: false,
          });
        } finally {
          localStorage.removeItem(MARKER);
          currentToken = "";
          await deleteToken(getMessaging(app));
        }
      },
    });
    if (current()) refreshedAt = Date.now();
  });
}
export function startStudioPushLifecycle(uid: string) {
  let stopped = false;
  const refresh = () => {
    if (!stopped && document.visibilityState === "visible")
      void refreshStudioPush(uid).catch(() => {});
  };
  refresh();
  const timer = window.setInterval(refresh, 15 * 60_000);
  window.addEventListener("online", refresh);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    stopped = true;
    window.clearInterval(timer);
    window.removeEventListener("online", refresh);
    window.removeEventListener("focus", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}
