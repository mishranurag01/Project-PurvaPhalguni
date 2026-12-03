import React from 'react';
import type { AdminFeature } from '../../src/shared/adminFeatures';
import type { Screen } from './routes';
const operations = [{ href: '#/bookings', label: 'Requests & reconciliation' }, { href: '#/admin/bookings', label: 'Consultations' }];
const communications = [{ href: '#/messages', label: 'Compose & templates' }, { href: '#/notifications', label: 'Notification inbox' }, { href: '#/admin/studio', label: 'Communication studio' }];
const professional = [{ href: '#/admin/astrology', label: 'Astrology' }, { href: '#/admin/knowledge', label: 'Knowledge' }, { href: '#/admin/research', label: 'Research' }];
/** These are route links, not ARIA tabs: browser history and existing deep links stay native. */
export function WorkspaceContext({ screen, feature, onNavigate }: { screen: Screen; feature?: AdminFeature; onNavigate: React.MouseEventHandler<HTMLAnchorElement> }) {
  const items = screen === 'bookings' || feature === 'bookings' ? operations : screen === 'messages' || screen === 'notifications' || feature === 'studio' ? communications : professional.some(item => item.href === `#/admin/${feature}`) ? professional : [];
  if (!items.length) return null;
  const current = feature ? `#/admin/${feature}` : `#/${screen}`;
  return <nav className="workspace-context" aria-label="Related workspace">{items.map(item => <a key={item.href} href={item.href} onClick={onNavigate} aria-current={item.href === current ? 'page' : undefined}>{item.label}</a>)}</nav>;
}
