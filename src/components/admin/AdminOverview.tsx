import { ArrowUpRight, CalendarDays, Clock3, Wallet, Bell } from "lucide-react";
import { WorkspaceState } from "./WorkspaceState";
import React, { useEffect, useState } from "react";
import { subscribeAdminBookings } from "../../services/studio/bookingRepository";
import { subscribeStudioNotifications } from "../../services/studio/notificationRepository";
import {
  dashboardSummary,
  type DashboardFeed,
} from "../../shared/adminDashboard";
import { bookingLink } from "../../shared/adminRoutes";
import type { Identity } from "../../services/adminSession";
export function useDashboard(user: Identity) {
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
      icon: CalendarDays,
      note: "Awaiting your review",
      label: "New requests",
      value: summary.requests,
      unavailable: feed.bookingsLoading || !!feed.bookingsError,
      href: "#/bookings",
    },
    {
      icon: Clock3,
      note: "Confirmed appointments",
      label: "Today · UTC",
      value: summary.today,
      unavailable: feed.bookingsLoading || !!feed.bookingsError,
      href: "#/bookings",
    },
    {
      icon: Wallet,
      note: "Pending reconciliation",
      label: "Payment review",
      value: summary.paymentReview,
      unavailable: feed.bookingsLoading || !!feed.bookingsError,
      href: "#/bookings",
    },
    {
      icon: Bell,
      note: "In your notification inbox",
      label: "Unread alerts",
      value: summary.unread,
      unavailable: feed.notificationsLoading || !!feed.notificationsError,
      href: "#/notifications",
    },
  ];
  return (
    <section aria-label="Practice overview" className="dashboard-overview">
      <div className="page-intro dashboard-hero"><div>
        <p className="eyebrow">Practice overview</p>
        <h1>Welcome, {user.name}</h1>
        <p className="muted">
          A calm place to review requests and plan your day.
        </p>
        </div><a className="gold-button dashboard-action" href="#/bookings">Open booking inbox <ArrowUpRight size={17} aria-hidden="true" /></a>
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
            <span className="stat-label"><item.icon size={18} aria-hidden="true" />{item.label}</span>
            <strong>{item.unavailable ? "—" : item.value}</strong><span className="stat-note">{item.unavailable ? "Waiting for verified records" : item.note}</span>
          </a>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel">
          <header className="panel-heading"><div><p className="eyebrow">The booking desk</p><h2>Recent requests</h2></div><a href="#/bookings" aria-label="View all bookings"><ArrowUpRight size={20} aria-hidden="true" /></a></header>
          {feed.bookingsLoading ? (
            <WorkspaceState kind="loading" title="Loading bookings…">Your latest requests will appear here.</WorkspaceState>
          ) : feed.bookingsError ? (
            <div className="workspace-state state-error"><div><strong>Booking records unavailable</strong><p role="alert">{feed.bookingsError}</p><p>Check your connection and administrator access before continuing.</p></div></div>
          ) : !feed.bookings.length ? (
            <div className="workspace-state state-empty"><div><strong>No records to display</strong><p className="muted">
              {feed.cached
                ? "No cached bookings yet. Waiting for server synchronization."
                : "No persistent bookings recorded yet."}
            </p></div></div>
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
          <header className="panel-heading"><div><p className="eyebrow">Stay in the loop</p><h2>Recent activity</h2></div><a href="#/notifications" aria-label="View notification inbox"><ArrowUpRight size={20} aria-hidden="true" /></a></header>
          {feed.notificationsLoading ? (
            <WorkspaceState kind="loading" title="Loading activity…">Checking your notification inbox.</WorkspaceState>
          ) : feed.notificationsError ? (
            <div className="workspace-state state-error"><div><strong>Activity unavailable</strong><p role="alert">{feed.notificationsError}</p><p>Your records remain protected. Reconnect to verify access.</p></div></div>
          ) : !feed.notifications.length ? (
            <div className="workspace-state state-empty"><div><strong>No records to display</strong><p className="muted">
              {feed.cached
                ? "No cached alerts yet. Waiting for server synchronization."
                : "Your notification inbox is empty."}
            </p></div></div>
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
export function AdminOverview({
  user,
  onNavigate,
}: {
  user: Identity;
  onNavigate?: (href: string) => void;
}) {
  const feed = useDashboard(user);
  return (
    <div
      onClick={(event) => {
        const link = (event.target as HTMLElement).closest("a");
        if (link && onNavigate) {
          event.preventDefault();
          onNavigate(link.getAttribute("href") || "");
        }
      }}
    >
      <Dashboard user={user} feed={feed} />
    </div>
  );
}
