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
const navigation = [
  { id: "home", label: "Home", icon: Home },
  { id: "bookings", label: "Bookings", icon: CalendarDays },
  { id: "messages", label: "Messages", icon: MessageCircle },
  { id: "notifications", label: "Inbox", icon: Bell },
  { id: "settings", label: "Settings", icon: Settings },
] as const;
function useDashboard(user: Identity) {
  const [feed, setFeed] = useState<DashboardFeed>({
    bookings: [],
    notifications: [],
    bookingsLoading: true,
    notificationsLoading: true,
    bookingsError: "",
    notificationsError: "",
    cached: true,
  });
  useEffect(() => {
    let stopBookings = () => {};
    let stopNotifications = () => {};
    let bookingCache = true,
      notificationCache = true;
    try {
      stopBookings = subscribeAdminBookings(
        (data) => {
          bookingCache = data.cached;
          setFeed((previous) => ({
            ...previous,
            bookings: data.bookings,
            bookingsLoading: false,
            bookingsError: "",
            cached: bookingCache || notificationCache,
          }));
        },
        () =>
          setFeed((previous) => ({
            ...previous,
            bookings: [],
            bookingsLoading: false,
            bookingsError:
              "Bookings unavailable. Check permission and connection.",
          })),
      );
      stopNotifications = subscribeStudioNotifications(
        (items) =>
          setFeed((previous) => ({
            ...previous,
            notifications: items,
            notificationsLoading: false,
            notificationsError: "",
          })),
        () =>
          setFeed((previous) => ({
            ...previous,
            notifications: [],
            notificationsLoading: false,
            notificationsError:
              "Notifications unavailable. Check permission and connection.",
          })),
        (cached) => {
          notificationCache = cached;
          setFeed((previous) => ({
            ...previous,
            cached: bookingCache || notificationCache,
          }));
        },
      );
    } catch {
      setFeed((previous) => ({
        ...previous,
        bookingsLoading: false,
        notificationsLoading: false,
        bookingsError: "Administrator data could not be loaded.",
        notificationsError: "Administrator data could not be loaded.",
      }));
    }
    return () => {
      stopBookings();
      stopNotifications();
    };
  }, [user.uid]);
  return feed;
}
export function Dashboard({
  user,
  feed,
}: {
  user: Identity;
  feed: DashboardFeed;
}) {
  const summary = dashboardSummary(feed, user.uid);
  const counts = [
    {
      label: "New requests",
      value: summary.requests,
      unavailable: feed.bookingsLoading || !!feed.bookingsError,
      href: "#/bookings",
    },
    {
      label: "Today · UTC",
      value: summary.today,
      unavailable: feed.bookingsLoading || !!feed.bookingsError,
      href: "#/bookings",
    },
    {
      label: "Payment review",
      value: summary.paymentReview,
      unavailable: feed.bookingsLoading || !!feed.bookingsError,
      href: "#/bookings",
    },
    {
      label: "Unread alerts",
      value: summary.unread,
      unavailable: feed.notificationsLoading || !!feed.notificationsError,
      href: "#/notifications",
    },
  ];
  return (
    <section aria-label="Practice overview">
      <div className="page-intro">
        <p className="eyebrow">Practice overview</p>
        <h1>Welcome, {user.name}</h1>
        <p className="muted">
          A calm place to review requests and plan your day.
        </p>
      </div>
      {feed.cached && (
        <p className="state-banner" role="status">
          Cached or synchronizing records. Counts cover only the latest loaded
          records; reconnect for changes.
        </p>
      )}
      <div className="stat-grid">
        {counts.map((item) => (
          <a href={item.href} className="stat-card" key={item.label}>
            <span>{item.label}</span>
            <strong>{item.unavailable ? "—" : item.value}</strong>
          </a>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel">
          <h2>Recent requests</h2>
          {feed.bookingsLoading ? (
            <p role="status">Loading bookings…</p>
          ) : feed.bookingsError ? (
            <p role="alert">{feed.bookingsError}</p>
          ) : !feed.bookings.length ? (
            <p className="muted">
              {feed.cached
                ? "No cached bookings yet. Waiting for server synchronization."
                : "No persistent bookings recorded yet."}
            </p>
          ) : (
            <ul className="activity-list">
              {feed.bookings.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <a href={bookingLink(item.id)}>
                    <strong>{item.clientName || "Name not recorded"}</strong>
                    <span>
                      {item.serviceName} · {item.status.replaceAll("_", " ")}
                    </span>
                    <span>
                      {item.date} {item.timeSlot}{" "}
                      {item.appointmentTimezone || "Timezone unverified"}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <h2>Recent activity</h2>
          {feed.notificationsLoading ? (
            <p role="status">Loading activity…</p>
          ) : feed.notificationsError ? (
            <p role="alert">{feed.notificationsError}</p>
          ) : !feed.notifications.length ? (
            <p className="muted">
              {feed.cached
                ? "No cached alerts yet. Waiting for server synchronization."
                : "Your notification inbox is empty."}
            </p>
          ) : (
            <ul className="activity-list">
              {feed.notifications.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <a
                    href={
                      item.bookingId
                        ? bookingLink(item.bookingId)
                        : "#/notifications"
                    }
                  >
                    <strong>{item.title}</strong>
                    <span>{item.body}</span>
                    <time>{item.createdAt}</time>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="fine-print">
        Latest 100 bookings / alerts. Requested times are not appointments.
        Payment reconciliation and schedule validation remain server-controlled.
      </p>
    </section>
  );
}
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
    const update = () => setRoute(studioRoute(window.location.hash));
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
          {route.screen === "home" ? (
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
