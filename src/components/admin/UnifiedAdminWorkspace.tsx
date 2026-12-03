import "../../shared/adminFoundation.css";
import React, { useEffect, useState } from "react";
import { AdminPortal } from "./AdminPortal";
import { PracticeStore } from "../../services/store";
import { AdminSync } from "../../services/adminSync";
import { studioRequest } from "../../services/studio/studioApi";
import type { AdminState, ResourceRecord } from "../../shared/adminResources";
import type { UserProfile, WebsiteSettings } from "../../types/practice";
import { auth } from "../../services/firebase";
import { watchAdministrationChanges } from '../../services/studio/changeSubscriptions';
import type { AdminResource } from '../../shared/adminResources';

export function UnifiedAdminWorkspace({ onExit, shellNavigation }: {
  onExit: () => void;
  shellNavigation?: React.ComponentProps<typeof AdminPortal>["shellNavigation"];
}) {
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
    let stopChanges = () => {};
    let refreshing = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let retryDelay = 2000;
    let full = true;
    const dirty = new Set<AdminResource>();
    const dirtyUsers = new Set<string>();
    let fullUsers = false;
    let auditVisible = false;
    const eligible = () => [...dirty].filter(key => key !== 'audit_logs' || auditVisible);
    const uid = auth.currentUser?.uid;
    const refresh = async (keys?: AdminResource[], userIds?: string[]) => {
      if (keys) keys.forEach(key => dirty.add(key)); else full = true;
      if (keys?.includes('users')) {
        if (userIds?.length) userIds.forEach(id => dirtyUsers.add(id)); else fullUsers = true;
      }
      if (refreshing || !active) return;
      if (sync?.pending) {
        void sync.whenIdle().then(() => refresh([])).catch(() => {});
        return;
      }
      if (!full && sync && !eligible().length) return;
      const selected = full || !sync ? undefined : eligible().sort();
      const patches = selected?.includes('users') && !fullUsers ? [...dirtyUsers] : [];
      if (!selected || selected.includes('users')) { dirtyUsers.clear(); fullUsers = false; }
      full = false;
      if (selected) selected.forEach(key => dirty.delete(key)); else dirty.clear();
      const generation = sync?.generation;
      refreshing = true;
      try {
        const resources = selected?.filter(key => key !== 'users' || !patches.length);
        const state = resources?.length === 0 ? {} as AdminState : await studioRequest<AdminState>("administration" + (resources ? '?resources=' + resources.join(',') : ''));
        const userChanges: { id: string; value: any | null }[] = [];
        // Bound URL and RPC batches. A legacy/nonconforming UID uses the full,
        // existing guarded read instead of silently dropping that profile.
        for (let start = 0; start < patches.length; start += 50) {
          const result = await studioRequest<{ userChanges: typeof userChanges }>('administration?resources=users&userIds=' + encodeURIComponent(JSON.stringify(patches.slice(start, start + 50))));
          userChanges.push(...result.userChanges);
        }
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
          // Private change feeds start only after fresh backend authorization.
          stopChanges = watchAdministrationChanges((keys, ids) => void refresh(keys, ids));
        } else if (generation === sync.generation) sync.refresh(state);
        else (selected || Object.keys(state) as AdminResource[]).forEach(key => dirty.add(key));
        if (patches.length && sync && !(await sync.patchUsers(userChanges, generation!))) {
          patches.forEach(id => dirtyUsers.add(id)); dirty.add('users');
        }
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
        retryDelay = 2000;
        if (retry !== undefined) { clearTimeout(retry); retry = undefined; }
      } catch (error) {
        if (active) {
          setMessage(
            error instanceof Error
              ? error.message
              : "Administration records unavailable.",
          );
          setFailed(true);
          if (retry === undefined) {
            retry = setTimeout(() => { retry = undefined; void refresh(selected); }, retryDelay);
            retryDelay = Math.min(retryDelay * 2, 60000);
          }
        }
      } finally {
        refreshing = false;
        if (active && (full || eligible().length)) void refresh([]);
      }
    };
    void refresh();
    const resourceView = (event: Event) => {
      auditVisible = (event as CustomEvent).detail === 'audit';
      if (auditVisible) void refresh(['audit_logs']);
    };
    window.addEventListener('admin-resource-view', resourceView);
    const foreground = () => void refresh([]);
    const explicitRefresh = () => void refresh();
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
    window.addEventListener("admin-refresh", explicitRefresh);
    return () => {
      active = false;
      if (retry !== undefined) clearTimeout(retry);
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("admin-navigation-blocked", navigationBlocked);
      window.removeEventListener("offline", offline);
      stopChanges();
      window.removeEventListener('admin-resource-view', resourceView);
      disconnect();
      sync?.stop();
      window.removeEventListener("focus", foreground);
      window.removeEventListener("online", foreground);
      window.removeEventListener("admin-refresh", explicitRefresh);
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
            shellNavigation={shellNavigation}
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
