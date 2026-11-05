import React, { useState } from "react";
import { studioRequest } from "../../services/studio/studioApi";
export function NotificationDiagnostics() {
  const [items, setItems] = useState<
    { id: string; state: string; attempts: number; errorCode: string }[]
  >([]);
  const [message, setMessage] = useState(
    "FCM acceptance does not confirm notification display on a device.",
  );
  const [busy, setBusy] = useState(false);
  return (
    <details>
      <summary>Push delivery diagnostics</summary>
      <p role="status">{message}</p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const result = await studioRequest<{ items: typeof items }>(
              "notification-devices/diagnostics",
            );
            setItems(result.items);
            setMessage(
              result.items.length
                ? "Delivery records for your account (up to 100). Device display remains unconfirmed."
                : "No delivery records for this account.",
            );
          } catch {
            setMessage(
              "Delivery diagnostics unavailable. Check your connection and administrator access.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        Refresh delivery diagnostics
      </button>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            {item.state === "provider_accepted"
              ? "Accepted by FCM; device display unconfirmed"
              : item.state.replaceAll("_", " ")}{" "}
            · attempts {item.attempts || 0}
            {item.errorCode ? " · " + item.errorCode : ""}
          </li>
        ))}
      </ul>
    </details>
  );
}
