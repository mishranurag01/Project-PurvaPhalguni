/** Both shells render this registry through AdminPortal. Add features here once. */
export const ADMIN_FEATURES = [
  { id: "dashboard", label: "Dashboard", group: "Overview" },
  { id: "bookings", label: "Bookings & Consultations", group: "Overview" },
  { id: "studio", label: "Messages & Notifications", group: "Overview" },
  { id: "clients", label: "Clients & Assignments", group: "Overview" },
  { id: "services", label: "Services & Pricing", group: "Management" },
  { id: "payments", label: "Payments & Refunds", group: "Management" },
  { id: "affiliates", label: "Affiliate Practitioners", group: "Management" },
  {
    id: "content",
    label: "Website Content & Brand",
    group: "Website & Community",
  },
  { id: "reviews", label: "Client Reviews", group: "Website & Community" },
  {
    id: "astrology",
    label: "Astrology Workspace",
    group: "Professional Workspace",
  },
  {
    id: "knowledge",
    label: "Knowledge Centre",
    group: "Professional Workspace",
  },
  {
    id: "research",
    label: "Research Workspace",
    group: "Professional Workspace",
  },
  {
    id: "audit",
    label: "Security & Audit Logs",
    group: "System Administration",
  },
  {
    id: "settings",
    label: "Settings & Admin Account",
    group: "System Administration",
  },
] as const;
export type AdminFeature = (typeof ADMIN_FEATURES)[number]["id"];
