import React from "react";
import {
  Home,
  CalendarDays,
  MessageCircle,
  Bell,
  Settings,
} from "lucide-react";
import type { Screen } from "./routes";
const navigation = [
  { id: "home", label: "Home", icon: Home },
  { id: "bookings", label: "Bookings", icon: CalendarDays },
  { id: "messages", label: "Messages", icon: MessageCircle },
  { id: "notifications", label: "Inbox", icon: Bell },
  { id: "admin", label: "Admin", icon: Settings },
] as const;
export function StudioNavigation({
  active,
  desktop = false,
}: {
  active: Screen;
  desktop?: boolean;
}) {
  return (
    <div className="nav-items">
      {(desktop
        ? [
            ...navigation,
            { id: "settings", label: "Settings", icon: Settings } as const,
          ]
        : navigation
      ).map(({ id, label, icon: Icon }) => (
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
