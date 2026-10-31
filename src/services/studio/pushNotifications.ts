import {
  requestPushRegistration,
  removePushRegistration,
} from "../../shared/notificationPermission";
import {
  getMessaging,
  getToken,
  deleteToken,
  isSupported,
} from "firebase/messaging";
import { app } from "../firebase";
import { studioRequest } from "./studioApi";
let currentToken = "";
export async function enableStudioPush() {
  const key = import.meta.env.VITE_STUDIO_VAPID_KEY;
  if (!key || !(await isSupported()))
    throw new Error("Push is not configured or supported on this browser.");
  const worker = await navigator.serviceWorker.getRegistration("/");
  if (!worker?.active || !worker.active.scriptURL.endsWith("/sw.js"))
    throw new Error("Open the installed Studio to enable push.");
  currentToken = await requestPushRegistration({
    permission: () => Notification.requestPermission(),
    token: () =>
      getToken(getMessaging(app), {
        vapidKey: key,
        serviceWorkerRegistration: worker,
      }),
    register: (token) =>
      studioRequest("notification-devices", "PUT", {
        token,
        enabled: true,
      }).then(() => {}),
    remove: () => deleteToken(getMessaging(app)).then(() => {}),
  });
}
export async function disableStudioPush() {
  await removePushRegistration({
    unregister: async () => {
      if (
        !currentToken &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted" &&
        import.meta.env.VITE_STUDIO_VAPID_KEY &&
        (await isSupported())
      ) {
        const worker = await navigator.serviceWorker.getRegistration("/");
        if (worker?.active?.scriptURL.endsWith("/sw.js"))
          currentToken = await getToken(getMessaging(app), {
            vapidKey: import.meta.env.VITE_STUDIO_VAPID_KEY,
            serviceWorkerRegistration: worker,
          });
      }
      if (currentToken)
        await studioRequest("notification-devices", "PUT", {
          token: currentToken,
          enabled: false,
        });
    },
    remove: async () => {
      currentToken = "";
      if (await isSupported()) await deleteToken(getMessaging(app));
    },
  });
}
