import { PracticeStore } from "../../src/services/store";
import {
  Dashboard,
  useDashboard,
} from "../../src/components/admin/AdminOverview";
export { Dashboard } from "../../src/components/admin/AdminOverview";
import React, { Suspense, lazy, useEffect, useState } from "react";
import {
  Bell,
  CalendarDays,
  Home,
  MessageCircle,
  Settings,
  Wifi,
  WifiOff,
} from "lucide-react";
import { subscribeAdminBookings } from "../../src/services/studio/bookingRepository";
import { subscribeStudioNotifications } from "../../src/services/studio/notificationRepository";
import { AuthGate } from "./AuthGate";
import { dashboardSummary, type DashboardFeed } from "./dashboard";
import { bookingLink, studioRoute, type Screen } from "./routes";
import type { Identity } from "./session";
import { STUDIO_VERSION } from "./version";
import { useInstall } from "./install";
const Management = lazy(() =>
  import("../../src/components/admin/StudioManagementPanel").then((module) => ({
    default: module.StudioManagementPanel,
  })),
);
const Administration = lazy(() =>
  import("../../src/components/admin/UnifiedAdminWorkspace").then((module) => ({
    default: module.UnifiedAdminWorkspace,
  })),
);
const navigation = [
  { id: "home", label: "Home", icon: Home },
  { id: "bookings", label: "Bookings", icon: CalendarDays },
  { id: "messages", label: "Messages", icon: MessageCircle },
  { id: "notifications", label: "Inbox", icon: Bell },
  { id: "admin", label: "Admin", icon: Settings },
  { id: "settings", label: "Settings", icon: Settings },
] as const;
export function StudioWorkspace({
  user,
  onSignOut,
}: {
  user: Identity;
  onSignOut: () => Promise<void>;
}) {
  const [route, setRoute] = useState(() => studioRoute(window.location.hash));
  const [online, setOnline] = useState(navigator.onLine);
  const feed = useDashboard(user);
  const install = useInstall();
  useEffect(() => {
    const update = () => {
      if (PracticeStore.hasPendingAdministration) {
        history.replaceState(null, "", "#/admin");
        window.dispatchEvent(new Event("admin-navigation-blocked"));
        return;
      }
      setRoute(studioRoute(window.location.hash));
    };
    window.addEventListener("hashchange", update);
    const connection = () => setOnline(navigator.onLine);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
    };
  }, []);
  useEffect(() => {
    document
      .querySelector<HTMLElement>("#studio-content")
      ?.focus({ preventScroll: true });
  }, [route.screen, route.bookingId]);
  return (
    <div className="studio-app">
      <aside className="studio-sidebar">
        <a className="brand" href="#/home">
          <img src="/icons/studio-192.png" alt="" width="42" height="42" />
          <span>
            PurvaPhalguni<strong>Studio</strong>
          </span>
        </a>
        <p className="sidebar-note">Private administrator workspace</p>
        <StudioNavigation active={route.screen} />
        <button className="quiet signout" onClick={() => void onSignOut()}>
          Sign out
        </button>
      </aside>
      <div className="studio-main">
        <header className="studio-topbar">
          <a href="#/home" className="mobile-brand">
            PurvaPhalguni <strong>Studio</strong>
          </a>
          <span className="connection">
            {online ? <Wifi size={16} /> : <WifiOff size={16} />}{" "}
            {online ? "Connected" : "Offline"}
          </span>
          <a
            href="#/settings"
            aria-label="Account settings"
            className="account-link"
          >
            {user.name.slice(0, 1).toUpperCase()}
          </a>
        </header>
        <main id="studio-content" tabIndex={-1}>
          {route.screen === "admin" ? (
            <Suspense fallback={<p role="status">Loading administration…</p>}>
              <Administration
                onExit={() => {
                  window.location.hash = "#/home";
                }}
              />
            </Suspense>
          ) : route.screen === "home" ? (
            <Dashboard user={user} feed={feed} />
          ) : route.screen === "settings" ? (
            <section className="panel settings">
              <p className="eyebrow">Your workspace</p>
              <h1>Settings</h1>
              <dl>
                <dt>Signed-in account</dt>
                <dd>{user.email || user.uid}</dd>
                <dt>Access</dt>
                <dd>
                  Administrator membership verified by the backend. Rechecked on
                  token refresh, foreground/connection changes and every minute
                  while visible.
                </dd>
                <dt>Connection</dt>
                <dd>
                  {online ? "Online" : "Offline; reconnect to verify access"}
                </dd>
                <dt>App version</dt>
                <dd>{STUDIO_VERSION}</dd>
                <dt>Storage</dt>
                <dd>
                  Firebase SDK manages sign-in persistence. No private booking
                  or bank evidence is stored in the service-worker cache. No
                  offline writes.
                </dd>
                <dt>Notifications</dt>
                <dd>Persistent inbox only. Push and email are not enabled.</dd>
                <dt>Installation</dt>
                <dd>
                  {install.standalone
                    ? "Running as an installed app"
                    : install.available
                      ? "Installation available"
                      : "Use Android Chrome’s menu → Install app / Add to Home screen when available."}
                </dd>
              </dl>
              {install.available && (
                <button
                  className="gold-button"
                  onClick={() => void install.prompt()}
                >
                  Install Studio
                </button>
              )}
              <p role="status">{install.message}</p>
              <button className="gold-button" onClick={() => void onSignOut()}>
                Sign out securely
              </button>
              <p className="fine-print">
                Sign-out locks this workspace immediately. Revoked access,
                cleared site storage and invalid credentials can end a session;
                login is not permanent.
              </p>
            </section>
          ) : (
            <section className="studio-surface">
              <div className="page-intro">
                <p className="eyebrow">Practice management</p>
                <h1>
                  {route.screen === "notifications"
                    ? "Notification inbox"
                    : route.screen === "messages"
                      ? "Message workspace"
                      : "Bookings"}
                </h1>
                <p className="muted">
                  {route.screen === "messages"
                    ? "Personalize a draft. You press Send in WhatsApp."
                    : route.screen === "notifications"
                      ? "Persistent alerts, with your own read receipts."
                      : "Review, reconcile and schedule with the same Phase 2 safeguards."}
                </p>
              </div>
              <Suspense fallback={<p role="status">Loading workspace…</p>}>
                <Management
                  key={route.screen}
                  mode={route.screen}
                  initialBookingId={route.bookingId}
                  onBookingOpen={(id) => {
                    window.location.hash = bookingLink(id);
                  }}
                />
              </Suspense>
            </section>
          )}
        </main>
      </div>
      <nav className="studio-bottom" aria-label="Mobile navigation">
        <StudioNavigation active={route.screen} />
      </nav>
    </div>
  );
}
function StudioNavigation({ active }: { active: Screen }) {
  return (
    <div className="nav-items">
      {navigation.map(({ id, label, icon: Icon }) => (
        <a
          key={id}
          href={"#/" + id}
          aria-current={active === id ? "page" : undefined}
        >
          <Icon size={21} />
          <span>{label}</span>
        </a>
      ))}
    </div>
  );
}
export function StudioApp() {
  return (
    <AuthGate>
      {(user, onSignOut) => (
        <StudioWorkspace user={user} onSignOut={onSignOut} />
      )}
    </AuthGate>
  );
}
