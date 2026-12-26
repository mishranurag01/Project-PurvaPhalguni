import React, { useId } from 'react';
import { Home, CalendarDays, MessageCircle, Briefcase, Settings, Bell, Star } from 'lucide-react';
import type { Screen } from './routes';
import type { AdminFeature } from '../../src/shared/adminFeatures';
import { ADMINISTRATION_GROUPS } from './navigationConfig';

export function AdministrationNavigation({ active, role = 'admin', onNavigate }: {
  active?: AdminFeature;
  role?: string;
  onNavigate?: React.MouseEventHandler<HTMLAnchorElement>;
}) {
  const headingPrefix = useId();
  if (role !== 'admin') return null;
  return <nav aria-label="Administration" className="administration-navigation">
    {ADMINISTRATION_GROUPS.map(group => <section key={group.id} aria-labelledby={`${headingPrefix}-${group.id}`}>
      <h2 id={`${headingPrefix}-${group.id}`}>{group.label}</h2>
      {group.entries.filter(entry => entry.requiredRole === role).map(({ id, label, href, icon: Icon }) =>
        <a key={id} href={href} onClick={onNavigate} aria-current={active === id ? 'page' : undefined}>
          <Icon size={18} aria-hidden="true" /><span>{label}</span>
        </a>)}
    </section>)}
  </nav>;
}
const navigation = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'bookings', label: 'Bookings', icon: CalendarDays },
  { id: 'messages', label: 'Messages', icon: MessageCircle },
  { id: 'workspace', label: 'Workspace', icon: Briefcase },
] as const;
export function StudioNavigation({ active, desktop = false, drawerOpen = false, adminFeature, onAdminOpen, onNavigate }: {
  active: Screen;
  desktop?: boolean;
  drawerOpen?: boolean;
  adminFeature?: AdminFeature;
  onAdminOpen?: React.MouseEventHandler<HTMLButtonElement>;
  onNavigate?: React.MouseEventHandler<HTMLAnchorElement>;
}) {
  return <div className="nav-items">
    {navigation.map(({ id, label, icon: Icon }) => <a key={id} href={`#/${id}`} onClick={onNavigate} aria-current={adminFeature === 'services' ? undefined : active === id ? 'page' : undefined}>
      <Icon size={21} aria-hidden="true" /><span>{label}</span>
    </a>)}
    {!desktop && (adminFeature === 'services'
      ? <a href="#/admin/services" onClick={onNavigate} aria-current="page"><Star size={21} aria-hidden="true" /><span>Services</span></a>
      : <button type="button" onClick={onAdminOpen} aria-label="Open administration" aria-haspopup="dialog" aria-controls="studio-admin-drawer" aria-expanded={drawerOpen} aria-current={active === 'admin' ? 'page' : undefined}>
          <Settings size={21} aria-hidden="true" /><span>Admin</span>
        </button>)}
    {desktop && <>
      <a href="#/notifications" onClick={onNavigate} aria-current={active === 'notifications' ? 'page' : undefined}><Bell size={21} aria-hidden="true" /><span>Notification inbox</span></a>
    </>}
  </div>;
}
