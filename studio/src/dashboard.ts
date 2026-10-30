import type { BookingSession } from "../../src/types/practice";
import type { StudioNotification } from "../../src/services/studio/notificationRepository";
export interface DashboardFeed {
  bookings: BookingSession[];
  notifications: StudioNotification[];
  bookingsLoading: boolean;
  notificationsLoading: boolean;
  bookingsError: string;
  notificationsError: string;
  cached: boolean;
}
export function dashboardSummary(
  feed: DashboardFeed,
  uid: string,
  day = new Date().toISOString().slice(0, 10),
) {
  return {
    requests: feed.bookings.filter(
      (booking) => booking.status === "pending_verification",
    ).length,
    today: feed.bookings.filter(
      (booking) =>
        ["confirmed", "rescheduled"].includes(booking.status) &&
        booking.date === day,
    ).length,
    paymentReview: feed.bookings.filter(
      (booking) =>
        booking.status === "pending_verification" &&
        booking.paymentStatus === "pending" &&
        booking.amount > 0,
    ).length,
    unread: feed.notifications.filter((item) => !item.readBy?.includes(uid))
      .length,
  };
}
