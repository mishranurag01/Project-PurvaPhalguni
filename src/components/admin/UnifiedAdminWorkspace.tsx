import "../../shared/adminFoundation.css";
import React, { useEffect, useState } from "react";
import { AdminPortal } from "./AdminPortal";
import { PracticeStore } from "../../services/store";
import { AdminSync } from "../../services/adminSync";
import { studioRequest } from "../../services/studio/studioApi";
import type { AdminState, ResourceRecord } from "../../shared/adminResources";
import type { UserProfile, WebsiteSettings } from "../../types/practice";
import { auth } from "../../services/firebase";

export function UnifiedAdminWorkspace({ onExit }: { onExit: () => void }) {
  const [recovery, setRecovery] = useState<unknown[]>([]);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState(
    "Loading authoritative administration records…",
  );
  const [failed, setFailed] = useState(false);
  const [settings, setSettings] = useState<WebsiteSettings>(
    PracticeStore.getSettings(),
  );
  const [admin, setAdmin] = useState<UserProfile | null>(null);
  useEffect(() => {
    let active = true;
    let sync: AdminSync | undefined;
    let disconnect = () => {};
    let refreshing = false;
    const uid = auth.currentUser?.uid;
    const refresh = async () => {
      if (refreshing || !active || sync?.pending) return;
      const generation = sync?.generation;
      refreshing = true;
      try {
        const state = await studioRequest<AdminState>("administration");
        if (!active || auth.currentUser?.uid !== uid) return;
        if (!sync) {
          sync = new AdminSync(
            state,
            (key, data) =>
              key === "audit_logs"
                ? studioRequest<ResourceRecord>(
                    "administration/events",
                    "POST",
                    data.value,
                  )
                : studioRequest<ResourceRecord>(
                    `administration/${key}`,
                    "PUT",
                    data,
                  ),
            (key, value) => {
              PracticeStore.hydrateAdministration(key, value);
              if (key === "settings") setSettings(value);
            },
            (text, error) => {
              if (active) {
                setMessage(text);
                setFailed(error);
                if (error) setRecovery(sync?.getRecoveryDrafts() || []);
              }
            },
          );
          disconnect = PracticeStore.connectAdministration(
            (key, value, version) => {
              if (key === "audit_logs") {
                const event = value[0];
                if (
                  !event ||
                  ![
                    "GENERATE_JHORA_CHART",
                    "DATA_EXPORT",
                    "VIEW_CLIENT_PROFILE",
                    "PASSWORD_CHANGED",
                  ].includes(event.action)
                )
                  return;
                value = {
                  action: event.action,
                  details: event.details,
                  isSensitive: event.isSensitive,
                };
              }
              if (!navigator.onLine)
                throw new Error(
                  "Reconnect before changing administration records.",
                );
              // Dedicated booking endpoints alone may alter bookings or payment verification.
              if (key === "bookings")
                throw new Error(
                  "Use the trusted booking workflow to change appointments.",
                );
              sync!.write(key, value, version);
            },
            {
              version: (key) => sync!.getVersion(key),
              flush: () => sync!.whenIdle(),
              pending: () => sync!.pending,
            },
          );
          setMessage("Administration records synchronized.");
        } else if (generation === sync.generation) sync.refresh(state);
        const identity = auth.currentUser;
        if (identity)
          setAdmin({
            id: identity.uid,
            email: identity.email || "",
            name: identity.displayName || "Administrator",
            role: "admin",
            consentGiven: true,
          });
        setReady(true);
      } catch (error) {
        if (active) {
          setMessage(
            error instanceof Error
              ? error.message
              : "Administration records unavailable.",
          );
          setFailed(true);
        }
      } finally {
        refreshing = false;
      }
    };
    void refresh();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 5000);
    const foreground = () => void refresh();
    const navigationBlocked = () =>
      setMessage(
        "Wait for the central save to finish before leaving this workspace.",
      );
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (sync?.pending) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("admin-navigation-blocked", navigationBlocked);
    const offline = () => {
      setMessage(
        "Offline. Reconnect and reload before editing administration records.",
      );
      setFailed(true);
    };
    window.addEventListener("offline", offline);
    window.addEventListener("focus", foreground);
    window.addEventListener("online", foreground);
    window.addEventListener("admin-refresh", foreground);
    return () => {
      active = false;
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("admin-navigation-blocked", navigationBlocked);
      window.removeEventListener("offline", offline);
      clearInterval(interval);
      disconnect();
      sync?.stop();
      window.removeEventListener("focus", foreground);
      window.removeEventListener("online", foreground);
      window.removeEventListener("admin-refresh", foreground);
      // Clear private administration records at the session boundary.
      for (const key of [
        "bookings",
        "users",
        "reviews",
        "knowledge_notes",
        "documents",
        "research_participants",
        "audit_logs",
        "bulletins",
        "payouts",
      ])
        PracticeStore.hydrateAdministration(key, []);
    };
  }, []);
  return (
    <section className="admin-foundation" aria-label="Unified administration">
      <p role={failed ? "alert" : "status"} className="admin-status text-sm">
        {message}
      </p>
      {recovery.length > 0 && (
        <details className="admin-status">
          <summary>Review unsaved recovery drafts before reloading</summary>
          <p>
            These private drafts are kept only in this open workspace. Copy
            needed values before reload; review the latest central record before
            saving again.
          </p>
          <textarea
            aria-label="Unsaved recovery drafts"
            readOnly
            rows={10}
            value={JSON.stringify(recovery, null, 2)}
          />
        </details>
      )}
      {failed && (
        <button
          type="button"
          className="border rounded p-2"
          onClick={() => location.reload()}
        >
          Reload and verify access
        </button>
      )}
      {ready && admin && (
        <fieldset disabled={failed} className="border-0 min-w-0 p-0 m-0">
          <AdminPortal
            admin={admin}
            settings={settings}
            onUpdateSettings={async (next, version) => {
              PracticeStore.saveSettings(next, version);
              await PracticeStore.waitForAdministration();
              setSettings(next);
            }}
            onExitPortal={() => {
              if (PracticeStore.hasPendingAdministration) {
                setMessage(
                  "Wait for the central save to finish before leaving this workspace.",
                );
                return;
              }
              onExit();
            }}
          />
        </fieldset>
      )}
    </section>
  );
}
