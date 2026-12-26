import { WorkspaceHub } from "./WorkspaceHub";
import { WorkspaceContext } from "./WorkspaceContext";
import { WorkspaceState } from "../../src/components/admin/WorkspaceState";
import { ADMINISTRATION_GROUPS } from "./navigationConfig";
import { RenderWakeControl } from './RenderWakeControl';
import { AdministrationDrawer } from "./AdministrationDrawer";
import { ADMIN_FEATURES } from "../../src/shared/adminFeatures";
import { WORKSPACE_FEATURES } from "./navigationConfig";
import { AdministrationNavigation, StudioNavigation } from "./Navigation";
import { AccountMenu } from "./AccountMenu";
import { PracticeStore } from "../../src/services/store";
import { Dashboard } from "../../src/components/admin/AdminDashboardView";
import { useDashboard } from "../../src/components/admin/AdminOverview";
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import {
  Menu,
  Wifi,
  WifiOff,
} from "lucide-react";
import { bookingLink, studioRoute, type Screen } from "./routes";
import type { Identity } from "./session";
import { STUDIO_VERSION } from "./version";
import { useInstall } from "./install";
import { hasStudioDraftsPending } from './appearance';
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
export function StudioWorkspace({
  user,
  onSignOut,
}: {
  user: Identity;
  onSignOut: () => Promise<void>;
}) {
  const [route, setRoute] = useState(() => studioRoute(window.location.hash));
  const navigationScreen: Screen = route.screen === 'admin' && WORKSPACE_FEATURES.some(feature => feature === (route.adminFeature || 'dashboard'))
    ? 'workspace' : route.screen;
  const isServicesCatalog = route.screen === 'admin' && route.adminFeature === 'services';
  const acceptedHash = useRef(window.location.hash);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const navigate: React.MouseEventHandler<HTMLAnchorElement> = event => {
    if (PracticeStore.hasPendingAdministration || hasStudioDraftsPending()) {
      event.preventDefault();
      window.dispatchEvent(new Event("admin-navigation-blocked"));
    }
  };
  const [online, setOnline] = useState(navigator.onLine);
  const feed = useDashboard(user);
  const install = useInstall();
  useEffect(() => {
    const update = () => {
      if (PracticeStore.hasPendingAdministration || hasStudioDraftsPending()) {
        history.replaceState(null, "", acceptedHash.current || "#/admin");
        window.dispatchEvent(new Event("admin-navigation-blocked"));
        return;
      }
      acceptedHash.current = window.location.hash;
      setRoute(studioRoute(window.location.hash));
    };
    window.addEventListener("hashchange", update);
    const connection = () => setOnline(navigator.onLine);
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasStudioDraftsPending()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, []);
  useEffect(() => {
    document
      .querySelector<HTMLElement>("#studio-content")
      ?.focus({ preventScroll: true });
  }, [route.screen, route.bookingId, route.adminFeature]);
  return (
    <div className={`studio-app ${isServicesCatalog ? "studio-catalog-screen" : ""}`}>
      <a href="#studio-content" className="studio-skip" onClick={event => { event.preventDefault(); document.getElementById("studio-content")?.focus(); }}>Skip to workspace</a>
      <aside className="studio-sidebar">
        <a className="brand" href="#/home" onClick={navigate}>
          <img src="/icons/studio-192.png" alt="" width="42" height="42" />
          <span>
            PurvaPhalguni<strong>Studio</strong>
          </span>
        </a>
        <p className="sidebar-note">Private administrator workspace</p>
        <nav aria-label="Operational navigation"><StudioNavigation active={navigationScreen} desktop onNavigate={navigate} /></nav>
        <AdministrationNavigation active={route.adminFeature} onNavigate={navigate} />
      </aside>
      <div className="studio-main">
        {!isServicesCatalog && <header className="studio-topbar">
          <button type="button" className="drawer-trigger" aria-label="Open administration" aria-haspopup="dialog" aria-controls="studio-admin-drawer" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}><Menu size={21} aria-hidden="true" /></button>
          <a href="#/home" className="mobile-brand" onClick={navigate}>
            PurvaPhalguni <strong>Studio</strong>
          </a>
          <span className="connection">
            {online ? <Wifi size={16} /> : <WifiOff size={16} />}{" "}
            {online ? "Connected" : "Offline"}
          </span>
          <AccountMenu user={user} onSignOut={onSignOut} />
        </header>}
        {!isServicesCatalog && <div className="studio-servicebar"><span className="servicebar-label">Practice connectivity</span><RenderWakeControl /></div>}
        {install.updateAvailable && <p role="status" className="panel">{install.message}</p>}
        <main id="studio-content" tabIndex={-1}>
          {!isServicesCatalog && <nav aria-label="Breadcrumb" className="studio-breadcrumb"><a href="#/home" onClick={navigate}>Home</a>{route.screen !== 'home' && <> / <span aria-current="page">{route.adminFeature ? ADMIN_FEATURES.find(feature => feature.id === route.adminFeature)?.label : route.screen}</span></>}</nav>}
          <WorkspaceContext screen={route.screen} feature={route.adminFeature} onNavigate={navigate} />
          {route.screen === "admin" && !isServicesCatalog && <header className="page-intro admin-page-intro"><p className="eyebrow">Administration</p><h1>{ADMINISTRATION_GROUPS.flatMap(group => group.entries).find(entry => entry.id === route.adminFeature)?.label || ADMIN_FEATURES.find(feature => feature.id === (route.adminFeature || 'dashboard'))?.label}</h1><p className="muted">A considered space to manage your practice.</p></header>}
          {route.screen === "admin" ? (
            <Suspense fallback={<WorkspaceState kind="loading" title="Loading administration…">Verifying access and loading your workspace.</WorkspaceState>}>
              <Administration
                shellNavigation={{ feature: route.adminFeature || 'dashboard', onNavigate: feature => {
                  if (PracticeStore.hasPendingAdministration) {
                    window.dispatchEvent(new Event('admin-navigation-blocked'));
                    return;
                  }
                  window.location.hash = `#/admin/${feature}`;
                } }}
                onExit={() => {
                  window.location.hash = "#/home";
                }}
              />
            </Suspense>
          ) : route.screen === "workspace" ? (
            <WorkspaceHub onNavigate={navigate} />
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
                <dd><a href="#/notifications" onClick={navigate}>Manage notification preferences in your inbox.</a></dd>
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
                      : "Review requests, reconcile payments and plan consultations."}
                </p>
              </div>
              <Suspense fallback={<WorkspaceState kind="loading" title="Loading workspace…">Preparing your practice tools.</WorkspaceState>}>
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
        <StudioNavigation active={navigationScreen} adminFeature={route.adminFeature} onNavigate={navigate} drawerOpen={drawerOpen} onAdminOpen={() => setDrawerOpen(true)} />
      </nav>
      <AdministrationDrawer open={drawerOpen} active={route.adminFeature} onClose={closeDrawer} onNavigate={navigate} />
    </div>
  );
}
