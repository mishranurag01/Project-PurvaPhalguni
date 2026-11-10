import React, { useState } from 'react';
import { ArrowUpRight, BookOpen, CalendarDays, Compass, MessageCircle, Settings, Users } from 'lucide-react';
import { ContextTabs } from '../../src/components/admin/ContextTabs';
const collections = [
  { id: 'practice', label: 'Practice', description: 'The daily work of a considered practice.', links: [
    { href: '#/admin/dashboard', label: 'Practice overview', note: 'Workload, client records and attention required', icon: Compass },
    { href: '#/admin/bookings', label: 'Consultations', note: 'Appointments, practitioner assignments and details', icon: CalendarDays },
    { href: '#/admin/studio', label: 'Communication studio', note: 'Booking context, message templates and notifications', icon: MessageCircle },
  ] },
  { id: 'professional', label: 'Professional tools', description: 'Space for interpretation, learning and discovery.', links: [
    { href: '#/admin/astrology', label: 'Astrology workspace', note: 'Client charts and astrological interpretation', icon: Compass },
    { href: '#/admin/knowledge', label: 'Knowledge centre', note: 'Practice notes, references and documents', icon: BookOpen },
    { href: '#/admin/research', label: 'Research workspace', note: 'Studies, consent and participant records', icon: Users },
  ] },
  { id: 'account', label: 'Inbox & account', description: 'Stay informed and make this workspace your own.', links: [
    { href: '#/notifications', label: 'Notification inbox', note: 'Alerts, read receipts and notification preferences', icon: MessageCircle },
    { href: '#/settings', label: 'Studio settings & installation', note: 'Your account, connectivity and installed app', icon: Settings },
  ] },
] as const;
export function WorkspaceHub({ onNavigate }: { onNavigate: React.MouseEventHandler<HTMLAnchorElement> }) {
  const [active, setActive] = useState('practice');
  return <section className="workspace-hub">
    <header className="page-intro"><p className="eyebrow">Your practice, connected</p><h1>Workspace</h1><p className="muted">A place for every part of your practice.</p></header>
    <ContextTabs id="workspace" label="Workspace collections" tabs={collections} active={active} onSelect={setActive} />
    <nav aria-label="Workspace tools" className="workspace-tools">
      {collections.map(collection => <div key={collection.id} id={`workspace-panel-${collection.id}`} role="tabpanel" aria-labelledby={`workspace-tab-${collection.id}`} tabIndex={0} hidden={active !== collection.id}>
        <p className="collection-description">{collection.description}</p><div className="workspace-card-grid">{collection.links.map(({ href, label, note, icon: Icon }) => <a key={href} href={href} onClick={onNavigate} className="workspace-card"><Icon className="workspace-card-icon" size={23} aria-hidden="true" /><h2>{label}</h2><p>{note}</p><ArrowUpRight className="workspace-card-arrow" size={19} aria-hidden="true" /></a>)}</div>
      </div>)}
    </nav>
  </section>;
}
