import { Users, ShieldCheck, Briefcase, Wallet, FileText, Star, Lock, Settings } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AdminFeature } from '../../src/shared/adminFeatures';

export interface AdministrationEntry {
  id: AdminFeature;
  label: string;
  href: `#/admin/${AdminFeature}`;
  icon: LucideIcon;
  requiredRole: 'admin';
}
interface AdministrationGroup { id: string; label: string; entries: readonly AdministrationEntry[] }
const entry = (id: AdminFeature, label: string, icon: LucideIcon): AdministrationEntry =>
  ({ id, label, href: `#/admin/${id}`, icon, requiredRole: 'admin' });
/** Presentation metadata only. AuthGate, AdminPortal and the API remain authoritative. */
export const ADMINISTRATION_GROUPS: readonly AdministrationGroup[] = [
  { id: 'operations', label: 'Operations & Team', entries: [
    entry('clients', 'Client Roster & Assignments', Users),
    entry('affiliates', 'Practitioner Governance', ShieldCheck),
  ] },
  { id: 'revenue', label: 'Revenue & Financials', entries: [
    entry('services', 'Services Catalog & Pricing', Briefcase),
    entry('payments', 'Treasury & Disbursements', Wallet),
  ] },
  { id: 'brand', label: 'Brand & Community', entries: [
    entry('content', 'Content Management', FileText),
    entry('reviews', 'Community Governance / Review Moderation', Star),
  ] },
  { id: 'security', label: 'System & Security', entries: [
    entry('audit', 'Security & Audit Logs', Lock),
    entry('settings', 'Admin Account & Platform Settings', Settings),
  ] },
];
export const WORKSPACE_FEATURES = ['dashboard', 'bookings', 'studio', 'astrology', 'knowledge', 'research'] as const satisfies readonly AdminFeature[];
