import { ADMIN_FEATURES, type AdminFeature } from "./adminFeatures";
export const SCREENS = [
  "home",
  "admin",
  "bookings",
  "messages",
  "notifications",
  "settings",
  "workspace",
] as const;
export type Screen = (typeof SCREENS)[number];
export function studioRoute(hash: string): {
  screen: Screen;
  bookingId?: string;
  adminFeature?: AdminFeature;
} {
  const value = hash.replace(/^#\/?/, "");
  const admin = /^admin\/([a-z]+)$/.exec(value);
  if (admin && ADMIN_FEATURES.some(feature => feature.id === admin[1]))
    return { screen: "admin", adminFeature: admin[1] as AdminFeature };
  const match = /^bookings\/([a-zA-Z0-9_-]{1,128})$/.exec(value);
  if (match) return { screen: "bookings", bookingId: match[1] };
  return {
    screen: SCREENS.includes(value as Screen) ? (value as Screen) : "home",
  };
}
export function bookingLink(id: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id))
    throw new Error("Invalid booking reference.");
  return "#/bookings/" + id;
}
