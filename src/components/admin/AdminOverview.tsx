import React, { useEffect, useState } from "react";
import { Dashboard } from "./AdminDashboardView";
export { Dashboard } from "./AdminDashboardView";
import { subscribeAdminBookings } from "../../services/studio/bookingRepository";
import { subscribeStudioNotifications } from "../../services/studio/notificationRepository";
import type { DashboardFeed } from "../../shared/adminDashboard";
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
