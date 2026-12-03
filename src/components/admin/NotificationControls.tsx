import { watchStudioSignal } from '../../services/studio/changeSubscriptions';
import { auth } from '../../services/firebase';
import {NotificationDiagnostics} from "./NotificationDiagnostics";
import React, { useEffect, useState } from "react";
import { studioRequest } from "../../services/studio/studioApi";
import {
  enableStudioPush,
  disableStudioPush,
} from "../../services/studio/pushNotifications";
export function NotificationControls() {
  const [status, setStatus] = useState(
    "Push is optional. Enable it from the installed Studio on this device.",
  );
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      await studioRequest<{ emailEnabled: boolean }>(
        "notification-devices/preferences",
      )
        .then((value) => {
          if (active) setEmail(value.emailEnabled);
        })
        .catch(error => { throw error; });
    };
    const uid = auth.currentUser?.uid;
    const stop = uid ? watchStudioSignal('studioPreferenceSignals/' + uid, refresh) : () => {};
    return () => { active = false; stop(); };
  }, []);
  const change = async (enable: boolean) => {
    setBusy(true);
    try {
      await (enable ? enableStudioPush() : disableStudioPush());
      setStatus(
        enable
          ? "Push enabled on this device."
          : "Push disabled on this device.",
      );
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Push settings unavailable.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <NotificationDiagnostics />
      <label>
        <input
          type="checkbox"
          checked={email}
          disabled={busy}
          onChange={async (event) => {
            const value = event.target.checked;
            setBusy(true);
            try {
              await studioRequest("notification-devices/preferences", "PUT", {
                emailEnabled: value,
              });
              setEmail(value);
              setStatus(
                "Email preference saved across Admin and Studio. Delivery requires a configured server provider.",
              );
            } catch {
              setStatus("Email preference could not be saved.");
            } finally {
              setBusy(false);
            }
          }}
        />{" "}
        Allow important-event email fallback (provider setup required)
      </label>
      <p role="status">{status}</p>
      <button disabled={busy} type="button" onClick={() => void change(true)}>
        Enable device notifications
      </button>
      {" · "}
      <button disabled={busy} type="button" onClick={() => void change(false)}>
        Disable device notifications
      </button>
    </div>
  );
}
