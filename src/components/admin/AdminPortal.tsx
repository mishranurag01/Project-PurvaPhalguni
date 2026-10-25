import React, { useState, useEffect } from 'react';
import { VISION_INITIAL_PRICES, visionPriceDisplay, formatVisionINR, type VisionPriceConfig } from '../../utils/visionPricing';
import {
  UserProfile,
  ServicePlan,
  BookingSession,
  ReviewItem,
  KnowledgeNote,
  KnowledgeDocument,
  ResearchStudy,
  ResearchParticipant,
  AuditLogEntry,
  WebsiteSettings,
  PartnerPayout,
  AdminBulletin,
  PayoutMethod,
  BulletinPriority
} from '../../types/practice';
import { PracticeStore } from '../../services/store';
import { saveVisionCatalogService } from '../../services/visionServiceCatalog';
import { JHoraService } from '../../services/jhoraService';
import { InteractiveKundali } from '../InteractiveKundali';
import { PlanetaryMatrix } from '../PlanetaryMatrix';
import { DashaTransitTimeline } from '../DashaTransitTimeline';
import { MagneticButton } from '../MagneticButton';
import { AddAffiliateModal } from './AddAffiliateModal';
import { RemoveAffiliateModal } from './RemoveAffiliateModal';
import { EditAffiliateModal } from './EditAffiliateModal';
import { PartnerPayoutModal } from './PartnerPayoutModal';
import { PracticeBroadcastModal } from './PracticeBroadcastModal';
import { AffiliatesManagementPanel } from './AffiliatesManagementPanel';
import {
  ShieldCheck,
  TrendingUp,
  Users,
  Calendar,
  DollarSign,
  Star,
  Settings,
  BookOpen,
  FileText,
  Activity,
  Lock,
  Key,
  Eye,
  EyeOff,
  Edit3,
  CheckCircle2,
  XCircle,
  Plus,
  Trash2,
  Download,
  AlertTriangle,
  AlertCircle,
  HeartPulse,
  LogOut,
  Search,
  Sparkles,
  UserPlus,
  UserMinus,
  Radio,
  Bell,
  CreditCard,
  ArrowUpRight,
  Wallet,
  Briefcase,
  Clock,
  BarChart3,
  Sliders,
  Check,
  Send
} from 'lucide-react';
import { soundSynth } from '../../utils/soundAmbience';
import { PermissionDenied } from '../common/PermissionDenied';

interface AdminPortalProps {
  admin: UserProfile;
  settings: WebsiteSettings;
  onUpdateSettings: (newSettings: WebsiteSettings) => void;
  onExitPortal: () => void;
  reducedMotion?: boolean;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  admin,
  settings: initialSettings,
  onUpdateSettings,
  onExitPortal,
  reducedMotion = false
}) => {
  if (!admin || admin.role !== 'admin') {
    return (
      <PermissionDenied
        requiredRoleName="Practice Administrators"
        customMessage="Only authorized practice administrators have permission to access the Executive Admin Suite."
        onReturnHome={onExitPortal}
        onSwitchAccount={onExitPortal}
      />
    );
  }

  const [activeTab, setActiveTab] = useState<
    | 'dashboard'
    | 'content'
    | 'reviews'
    | 'services'
    | 'bookings'
    | 'clients'
    | 'affiliates'
    | 'payments'
    | 'astrology'
    | 'knowledge'
    | 'research'
    | 'audit'
    | 'settings'
  >('dashboard');

  // Website Settings Form State
  const [settings, setSettings] = useState<WebsiteSettings>(initialSettings);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState(false);

  // Data Collections
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [services, setServices] = useState<ServicePlan[]>([]);
  // Pricing changes stay in the editor until the administrator explicitly saves.
  const [priceDrafts, setPriceDrafts] = useState<Record<string, VisionPriceConfig>>({});
  const [savingPriceId, setSavingPriceId] = useState<string | null>(null);
  const getPriceDraft = (service: ServicePlan): VisionPriceConfig =>
    priceDrafts[service.id] ?? service.visionPricing ?? VISION_INITIAL_PRICES[service.code as keyof typeof VISION_INITIAL_PRICES] ?? {
      original: service.price, discounted: service.price, festive: service.price,
      showOriginal: false, showDiscounted: false, serviceEnabled: service.isActive, buttonLabel: 'Book now'
    };
  const updateVisionPrice = (service: ServicePlan, patch: Partial<VisionPriceConfig>) => {
    setPriceDrafts(previous => ({
      ...previous,
      [service.id]: { ...(previous[service.id] ?? getPriceDraft(service)), ...patch }
    }));
  };
  const saveVisionPrice = async (service: ServicePlan) => {
    const next = getPriceDraft(service);
    if ([next.original, next.discounted, next.festive].some(v => !Number.isFinite(v) || v < 0)) {
      setActionNotification('Please enter valid non-negative prices before saving.');
      return;
    }
    setSavingPriceId(service.id);
    try {
      await saveVisionCatalogService({ ...service, visionPricing: next, price: next[next.activeTier ?? 'discounted'], currency: 'INR', isActive: next.serviceEnabled });
      setServices(PracticeStore.getServices());
      setPriceDrafts(previous => { const updated = { ...previous }; delete updated[service.id]; return updated; });
      setActionNotification('Pricing saved to Firestore.');
    } catch (error) {
      setActionNotification(error instanceof Error ? `Price update failed: ${error.message}` : 'Price update failed.');
    } finally {
      setSavingPriceId(null);
    }
  };

  const [bookings, setBookings] = useState<BookingSession[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [knowledgeNotes, setKnowledgeNotes] = useState<KnowledgeNote[]>([]);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [researchStudy, setResearchStudy] = useState<ResearchStudy>(PracticeStore.getResearchStudy());
  const [researchParticipants, setResearchParticipants] = useState<ResearchParticipant[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [payouts, setPayouts] = useState<PartnerPayout[]>([]);
  const [bulletins, setBulletins] = useState<AdminBulletin[]>([]);
  const [workloadSummary, setWorkloadSummary] = useState(() => PracticeStore.getAffiliateWorkloadSummary());

  // Action Toast Notification
  const [actionNotification, setActionNotification] = useState<string | null>(null);

  // Modals
  const [showAddAffiliateModal, setShowAddAffiliateModal] = useState(false);
  const [showRemoveAffiliateModal, setShowRemoveAffiliateModal] = useState(false);
  const [targetRemoveAffiliate, setTargetRemoveAffiliate] = useState<UserProfile | null>(null);
  const [showEditAffiliateModal, setShowEditAffiliateModal] = useState(false);
  const [editingAffiliate, setEditingAffiliate] = useState<UserProfile | null>(null);
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [preselectedPayoutAffiliateId, setPreselectedPayoutAffiliateId] = useState<string | undefined>(undefined);
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);

  // Modals & Sub-forms
  const [selectedReview, setSelectedReview] = useState<ReviewItem | null>(null);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [newNoteCategory, setNewNoteCategory] = useState<KnowledgeNote['category']>('Medical Astrology Principles');
  const [searchAudit, setSearchAudit] = useState('');
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingFilter, setBookingFilter] = useState('all');
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);

  // Universal Astrology Workspace State
  const [astrologyClientId, setAstrologyClientId] = useState<string>('user-client-1');

  useEffect(() => {
    loadAllData();

    // Subscribe to real-time events across portals and actions
    const unsubscribe = PracticeStore.subscribe(() => {
      loadAllData();
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!selectedBookingId) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedBookingId(null); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [selectedBookingId]);
  const isUnassigned = (b: BookingSession) => !b.affiliateId || b.affiliateId === 'unassigned';
  const needsReview = (b: BookingSession) => b.paymentStatus === 'pending' || (b.status === 'confirmed' && isUnassigned(b));

  const loadAllData = () => {
    setUsers(PracticeStore.getUsers());
    setServices(PracticeStore.getServices());
    setBookings(PracticeStore.getBookings());
    setReviews(PracticeStore.getReviews());
    setKnowledgeNotes(PracticeStore.getKnowledgeNotes());
    setDocuments(PracticeStore.getDocuments());
    setResearchParticipants(PracticeStore.getResearchParticipants());
    setAuditLogs(PracticeStore.getAuditLogs());
    setPayouts(PracticeStore.getPayouts());
    setBulletins(PracticeStore.getBulletins());
    setWorkloadSummary(PracticeStore.getAffiliateWorkloadSummary());
  };

  const showToast = (msg: string) => {
    setActionNotification(msg);
    setTimeout(() => {
      setActionNotification((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleSaveWebsiteContent = (e: React.FormEvent) => {
    e.preventDefault();
    soundSynth.playCelestialChime();
    PracticeStore.saveSettings(settings);
    onUpdateSettings(settings);
    setSettingsSavedMsg(true);
    setTimeout(() => setSettingsSavedMsg(false), 2500);
  };

  // Admin Password Management State
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [showPasswordText, setShowPasswordText] = useState(false);

  const handleUpdateAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPasswordInput.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }

    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const isCurrentValid = await PracticeStore.verifyUserPassword(admin.id, currentPasswordInput);
      if (!isCurrentValid) {
        setPasswordError('Current password is incorrect. Please verify your existing password.');
        setIsUpdatingPassword(false);
        return;
      }

      await PracticeStore.updateUserPassword(admin.id, newPasswordInput);
      soundSynth.playCelestialChime();
      setPasswordSuccess('Admin password updated successfully with salted SHA-256 cryptographic digest.');
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      showToast('Admin password updated and cryptographically salted.');
    } catch (err: any) {
      setPasswordError(err?.message || 'Failed to update password.');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  // Review management: filter medical claims
  const handleToggleApproveReview = (reviewId: string) => {
    soundSynth.playSoftTap();
    const updated = reviews.map((r) => {
      if (r.id === reviewId) {
        // Prevent approval if it has medical claims
        if (r.hasMedicalClaims) {
          alert('Policy Violation: Reviews containing medical diagnosis or cure claims cannot be approved.');
          return r;
        }
        return { ...r, isApproved: !r.isApproved };
      }
      return r;
    });
    setReviews(updated);
    PracticeStore.saveReviews(updated);
    PracticeStore.logAction(admin.id, admin.name, 'admin', 'REVIEW_APPROVED', `Updated review approval status for ${reviewId}`);
  };

  const handleDeleteReview = (reviewId: string) => {
    const updated = reviews.filter((r) => r.id !== reviewId);
    setReviews(updated);
    PracticeStore.saveReviews(updated);
  };

  // Service management (Dispatches real-time SERVICES_UPDATED events)
  const handleToggleServiceActive = (serviceId: string) => {
    soundSynth.playSoftTap();
    const current = services.find((s) => s.id === serviceId);
    if (!current) return;
    const updated = PracticeStore.updateService(serviceId, { isActive: !current.isActive });
    if (updated) {
      setServices(PracticeStore.getServices());
      setActionNotification(`Service "${updated.name}" is now ${updated.isActive ? 'Active' : 'Archived'}. Event broadcasted.`);
      setTimeout(() => setActionNotification(null), 4000);
    }
  };

  const handleUpdateServiceDuration = (serviceId: string, newDurationMinutes: number) => {
    soundSynth.playSoftTap();
    const updated = PracticeStore.updateService(serviceId, {
      durationMinutes: newDurationMinutes,
      duration: `${newDurationMinutes} min`
    });
    if (updated) {
      setServices(PracticeStore.getServices());
      setActionNotification(`Updated "${updated.name}" duration to ${newDurationMinutes} min. Event broadcasted to Affiliate & Client portals.`);
      setTimeout(() => setActionNotification(null), 4000);
    }
  };

  // Client assignment to affiliate
  const handleAssignClient = (clientId: string, affiliateId: string) => {
    soundSynth.playSoftTap();
    const targetAffiliate = users.find((u) => u.id === affiliateId);
    const updated = users.map((u) => (u.id === clientId ? { ...u, assignedAffiliateId: affiliateId } : u));
    setUsers(updated);
    PracticeStore.saveUsers(updated);

    PracticeStore.logAction(
      admin.id,
      admin.name,
      'admin',
      'CLIENT_ASSIGNED',
      `Assigned client (${clientId}) to practitioner ${targetAffiliate?.name || affiliateId}`,
      true
    );
  };

  // Research participant withdrawal
  const handleWithdrawParticipant = (participantId: string) => {
    soundSynth.playSoftTap();
    const updated = researchParticipants.map((p) =>
      p.id === participantId ? { ...p, withdrawn: true, consentActive: false } : p
    );
    setResearchParticipants(updated);
    PracticeStore.saveResearchParticipants(updated);

    PracticeStore.logAction(
      admin.id,
      admin.name,
      'admin',
      'CONSENT_WITHDRAWN',
      `Withdrew research participant ${participantId} and anonymized metrics.`,
      true
    );
  };

  // Export anonymized research dataset (CSV)
  const handleExportResearchCSV = () => {
    const activeData = researchParticipants.filter((p) => !p.withdrawn);
    const csvRows = [
      ['Deidentified_ID', 'Intake_Date', 'Signatures', 'Outcome_Category', 'Outcome_Source'],
      ...activeData.map((p) => [
        p.deidentifiedId,
        p.intakeDate,
        `"${p.primaryAstrologicalSignatures.join('; ')}"`,
        `"${p.verifiedOutcomeCategory}"`,
        `"${p.outcomeSource}"`
      ])
    ];

    const csvContent = csvRows.map((e) => e.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Anonymized_Astro_Research_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    PracticeStore.logAction(
      admin.id,
      admin.name,
      'admin',
      'DATA_EXPORT',
      'Exported anonymized research dataset for statistical analysis.',
      true
    );
  };

  // Create Knowledge Note
  const handleCreateKnowledgeNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteTitle.trim() || !newNoteContent.trim()) return;

    soundSynth.playSoftTap();
    const newNote: KnowledgeNote = {
      id: `kn-${Date.now()}`,
      title: newNoteTitle.trim(),
      category: newNoteCategory,
      tags: ['Reference', 'Clinical Ethos'],
      excerpt: newNoteContent.slice(0, 100) + '...',
      content: newNoteContent.trim(),
      author: admin.name,
      updatedAt: new Date().toISOString().slice(0, 10),
      accessLevel: 'affiliate_accessible'
    };

    const updated = [newNote, ...knowledgeNotes];
    setKnowledgeNotes(updated);
    PracticeStore.saveKnowledgeNotes(updated);
    setNewNoteTitle('');
    setNewNoteContent('');
  };

  // Astrology calculation target
  const currentAstrologyClient = users.find((u) => u.id === astrologyClientId) || users[3];
  const chartRes = currentAstrologyClient
    ? JHoraService.calculateClientChart(currentAstrologyClient, {
        id: admin.id,
        name: admin.name,
        role: 'admin'
      })
    : null;

  const totalRevenue = bookings
    .filter((b) => b.paymentStatus === 'paid')
    .reduce((sum, b) => sum + b.amount, 0);

  const filteredLogs = auditLogs.filter(
    (l) =>
      l.actorName.toLowerCase().includes(searchAudit.toLowerCase()) ||
      l.action.toLowerCase().includes(searchAudit.toLowerCase()) ||
      l.details.toLowerCase().includes(searchAudit.toLowerCase())
  );

  return (
    <div className="pp-portal pp-admin-console pp-admin-fullscreen">
      {/* Top Banner */}
      <div className="pp-admin-header text-white rounded-2xl p-5 sm:p-6 mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#C59B4B] animate-pulse" />
            <span className="text-xs uppercase tracking-widest text-[#C59B4B] font-semibold">
              Executive Admin Suite
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white mt-1">
            Governance & Practice Administration
          </h1>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Full authority over services, bookings, research protocols, and ethical governance.
          </p>
        </div>

        <button
          onClick={onExitPortal}
          className="px-3.5 py-1.5 rounded-lg border border-[#334155] text-xs font-medium text-[#CBD5E1] hover:text-white flex items-center gap-1.5 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Exit Admin</span>
        </button>
      </div>

      
      {/* Main Grid: Navigation Tabs + Workspace Area */}
      <div className="pp-admin-shell">
        {/* Navigation Sidebar */}
        <nav id="admin-navigation" aria-label="Admin sections" className="pp-admin-sidebar bg-white border-r border-[#dce9e9] p-3 space-y-2"><section className="space-y-1.5"><h2 className="px-3 pt-4 pb-1 text-[10px] uppercase tracking-[0.15em] font-bold text-[#63838a]">Command Centre</h2><button type="button" onClick={() => setActiveTab('dashboard')} aria-current={activeTab === 'dashboard' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'dashboard' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><TrendingUp className="w-4 h-4 shrink-0" /><span>Dashboard</span></button>
<button type="button" onClick={() => setActiveTab('bookings')} aria-current={activeTab === 'bookings' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'bookings' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><Calendar className="w-4 h-4 shrink-0" /><span>Bookings & Consultations</span></button>
<button type="button" onClick={() => setActiveTab('clients')} aria-current={activeTab === 'clients' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'clients' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><Users className="w-4 h-4 shrink-0" /><span>Clients & Assignments</span></button></section>
<section className="space-y-1.5"><h2 className="px-3 pt-4 pb-1 text-[10px] uppercase tracking-[0.15em] font-bold text-[#63838a]">Practice Management</h2><button type="button" onClick={() => setActiveTab('services')} aria-current={activeTab === 'services' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'services' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><FileText className="w-4 h-4 shrink-0" /><span>Services & Pricing</span></button>
<button type="button" onClick={() => setActiveTab('payments')} aria-current={activeTab === 'payments' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'payments' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><DollarSign className="w-4 h-4 shrink-0" /><span>Payments & Refunds</span></button>
<button type="button" onClick={() => setActiveTab('affiliates')} aria-current={activeTab === 'affiliates' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'affiliates' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><ShieldCheck className="w-4 h-4 shrink-0" /><span>Affiliate Practitioners</span></button></section>
<section className="space-y-1.5"><h2 className="px-3 pt-4 pb-1 text-[10px] uppercase tracking-[0.15em] font-bold text-[#63838a]">Website & Community</h2><button type="button" onClick={() => setActiveTab('content')} aria-current={activeTab === 'content' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'content' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><Edit3 className="w-4 h-4 shrink-0" /><span>Website Content & Brand</span></button>
<button type="button" onClick={() => setActiveTab('reviews')} aria-current={activeTab === 'reviews' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'reviews' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><Star className="w-4 h-4 shrink-0" /><span>Client Reviews</span></button></section>
<section className="space-y-1.5"><h2 className="px-3 pt-4 pb-1 text-[10px] uppercase tracking-[0.15em] font-bold text-[#63838a]">Professional Workspace</h2><button type="button" onClick={() => setActiveTab('astrology')} aria-current={activeTab === 'astrology' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'astrology' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><Sparkles className="w-4 h-4 shrink-0" /><span>Astrology Workspace</span></button>
<button type="button" onClick={() => setActiveTab('knowledge')} aria-current={activeTab === 'knowledge' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'knowledge' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><BookOpen className="w-4 h-4 shrink-0" /><span>Knowledge Centre</span></button>
<button type="button" onClick={() => setActiveTab('research')} aria-current={activeTab === 'research' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'research' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><Activity className="w-4 h-4 shrink-0" /><span>Research Workspace</span></button></section>
<section className="space-y-1.5"><h2 className="px-3 pt-4 pb-1 text-[10px] uppercase tracking-[0.15em] font-bold text-[#63838a]">System Administration</h2><button type="button" onClick={() => setActiveTab('audit')} aria-current={activeTab === 'audit' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'audit' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><Lock className="w-4 h-4 shrink-0" /><span>Security & Audit Logs</span></button>
<button type="button" onClick={() => setActiveTab('settings')} aria-current={activeTab === 'settings' ? 'page' : undefined} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${activeTab === 'settings' ? 'bg-[#087e80] text-white shadow-sm' : 'text-[#526873] hover:bg-[#e9f5f4]'}`}><Key className="w-4 h-4 shrink-0" /><span>Settings & Admin Account</span></button></section></nav>

        {/* Dynamic Admin Panes with Smooth Entrance */}
        <div key={activeTab} className="pp-admin-workspace space-y-5 animate-fade-in-up">
          {/* TAB 1: DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-5">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div><h2 className="text-xl font-bold text-[#183039]">Overview</h2><p className="text-xs text-[#607982]">Welcome, {admin.name}. Your practice at a glance.</p></div>
                <button type="button" onClick={loadAllData} className="rounded-lg border border-[#c9dfdf] px-4 py-2 text-xs font-semibold text-[#087e80] hover:bg-[#eaf6f5]">Refresh</button>
              </div>
              <div className="pp-admin-kpis grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[
                  { label: 'Recorded Paid This Month', value: new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(bookings.filter(b => b.paymentStatus === 'paid' && b.createdAt.slice(0,7) === new Date().toISOString().slice(0,7)).reduce((sum,b) => sum + b.amount,0)), note: 'Recorded paid amounts (not reconciled)', tab: 'payments' as const, Icon: Wallet },
                  { label: 'Total Bookings', value: String(bookings.length), note: 'All recorded bookings', tab: 'bookings' as const, Icon: Calendar },
                  { label: 'Registered Clients', value: String(users.filter(u => u.role === 'client').length), note: 'Client accounts', tab: 'clients' as const, Icon: Users },
                  { label: 'Active Practitioners', value: String(users.filter(u => u.role === 'affiliate').length), note: 'All affiliate accounts', tab: 'affiliates' as const, Icon: ShieldCheck }
                ].map(item => <button key={item.tab} type="button" onClick={() => setActiveTab(item.tab)} className="pp-admin-kpi text-left bg-white p-5 rounded-2xl border border-[#dce9e9] hover:border-[#087e80] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087e80] transition-colors">
                  <div className="flex items-center justify-between"><span className="text-xs text-[#5a737d]">{item.label}</span><item.Icon className="w-4 h-4 text-[#087e80]"/></div>
                  <div className="text-2xl font-bold text-[#183039] mt-3">{item.value}</div>
                  <div className="flex justify-between items-center text-[11px] text-[#63838a] mt-2"><span>{item.note}</span><ArrowUpRight className="w-3.5 h-3.5"/></div>
                </button>)}
              </div>
              <section className="bg-white rounded-2xl border border-[#dce9e9] p-5">
                <h3 className="text-sm font-bold text-[#183039] flex gap-2 items-center"><AlertCircle className="w-4 h-4 text-[#087e80]"/>Attention Required</h3>
                <div className="mt-3 space-y-2">
                  {bookings.some(b => b.paymentStatus === 'pending') && (
                    <button type="button" onClick={() => { setBookingFilter('pending'); setActiveTab('bookings'); }} className="w-full text-left rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                      {bookings.filter(b => b.paymentStatus === 'pending').length} bookings have pending payment records. Check the bank/UPI receipt before approving any payment.
                    </button>
                  )}
                  {bookings.some(b => b.status === 'confirmed' && isUnassigned(b)) && (
                    <button type="button" onClick={() => { setBookingFilter('unassigned'); setActiveTab('bookings'); }} className="w-full text-left rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                      {bookings.filter(b => b.status === 'confirmed' && isUnassigned(b)).length} confirmed bookings need practitioner assignment.
                    </button>
                  )}
                  {!bookings.some(needsReview) && <p className="text-xs text-[#63838a]">No pending payments or unassigned confirmed bookings in loaded records. Other exceptions require backend verification.</p>}
                </div>
              </section>
              <section className="bg-white rounded-2xl border border-[#dce9e9] p-5">
                <div className="flex justify-between items-center gap-3"><h3 className="text-sm font-bold text-[#183039]">Recent Bookings</h3><button type="button" onClick={() => setActiveTab('bookings')} className="text-xs font-semibold text-[#087e80]">View All →</button></div>
                <div className="mt-3 divide-y divide-[#e7eeee]">{[...bookings].sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0,3).map(b => <div key={b.id} className="py-3 flex justify-between gap-3 items-start text-xs"><div><div className="font-semibold text-[#183039]">{b.clientName}</div><div className="text-[#607982] mt-1">{b.serviceName} · {b.date} · {b.timeSlot}</div></div><span className="capitalize text-[#087e80] font-semibold">{b.status}</span></div>)}{bookings.length === 0 && <p className="py-4 text-xs text-[#63838a]">No bookings yet.</p>}</div>
              </section>
            </div>
          )}

          {/* TAB 2: WEBSITE CONTENT (LIVE BRAND & TEXT EDITOR) */}
          {activeTab === 'content' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              <div>
                <h3 className="text-xl font-serif font-bold text-[#0F172A]">
                  Public Website Content & Brand Configuration
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Update your practice brand name, tagline, homepage hero copy, and non-medical disclaimer in real time.
                </p>
              </div>

              {settingsSavedMsg && (
                <div className="p-3 bg-emerald-50 text-emerald-800 rounded-xl text-xs flex items-center gap-2 border border-emerald-200">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Website content changes published globally.</span>
                </div>
              )}

              <form onSubmit={handleSaveWebsiteContent} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Brand Name
                    </label>
                    <input
                      type="text"
                      placeholder="Purva Phalguni"
                      value={settings.brandName || 'Purva Phalguni'}
                      onChange={(e) => setSettings({ ...settings, brandName: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] font-serif text-sm font-bold focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Primary Tagline
                    </label>
                    <input
                      type="text"
                      value={settings.tagline}
                      onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                    Mandatory Non-Medical Disclaimer (Enforced across all booking screens)
                  </label>
                  <textarea
                    rows={2}
                    value={settings.requiredDisclaimer}
                    onChange={(e) => setSettings({ ...settings, requiredDisclaimer: e.target.value })}
                    className="w-full p-3 rounded-xl border border-[#E8E2D8] bg-[#FAF3E3] text-[#7A5B20] text-xs focus:outline-none focus:border-[#C59B4B]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Sanctuary Contact Email
                    </label>
                    <input
                      type="email"
                      value={settings.contactEmail}
                      onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Sanctuary Contact Phone
                    </label>
                    <input
                      type="text"
                      value={settings.contactPhone}
                      onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                      Sanctuary Location
                    </label>
                    <input
                      type="text"
                      value={settings.officeLocation}
                      onChange={(e) => setSettings({ ...settings, officeLocation: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                    About Story Text
                  </label>
                  <textarea
                    rows={3}
                    value={settings.aboutStory}
                    onChange={(e) => setSettings({ ...settings, aboutStory: e.target.value })}
                    className="w-full p-3 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] text-xs focus:outline-none focus:border-[#C59B4B]"
                  />
                </div>

                <div>
                  <label className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                    Philosophy Text
                  </label>
                  <textarea
                    rows={3}
                    value={settings.aboutPhilosophy}
                    onChange={(e) => setSettings({ ...settings, aboutPhilosophy: e.target.value })}
                    className="w-full p-3 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] text-xs focus:outline-none focus:border-[#C59B4B]"
                  />
                </div>

                <div className="pt-4 text-right">
                  <MagneticButton type="submit" variant="primary" reducedMotion={reducedMotion}>
                    <span>Save Website Content</span>
                  </MagneticButton>
                </div>
              </form>
            </div>
          )}

          {/* TAB 3: REVIEWS MANAGER (STRICT NO MEDICAL CLAIMS) */}
          {activeTab === 'reviews' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[#E8E2D8]">
                <div>
                  <h3 className="text-xl font-serif font-bold text-[#0F172A]">
                    Client Reviews Governance
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Approve, reorder, or suppress client reviews. Strict automated filter prohibits claims of curing, diagnosing, or treating disease.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className={`p-5 rounded-2xl border transition-all ${
                      rev.hasMedicalClaims
                        ? 'bg-red-50/60 border-red-200'
                        : rev.isApproved
                        ? 'bg-[#FAF8F5] border-[#E8E2D8]'
                        : 'bg-white border-dashed border-[#E8E2D8]'
                    }`}
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-[#E8E2D8]/60 text-xs">
                      <div>
                        <span className="font-semibold text-[#0F172A]">{rev.clientName}</span>
                        <span className="text-[#78716C] ml-2">({rev.serviceUsed})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {rev.hasMedicalClaims ? (
                          <span className="text-[10px] bg-red-100 text-red-800 font-bold px-2 py-0.5 rounded border border-red-300 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Violates Non-Medical Policy
                          </span>
                        ) : (
                          <span className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                            rev.isApproved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                          }`}>
                            {rev.isApproved ? 'Approved & Public' : 'Pending Review'}
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-[#0F172A] italic mt-3 font-serif leading-relaxed">
                      "{rev.quote}"
                    </p>

                    <div className="mt-4 pt-3 border-t border-[#E8E2D8]/60 flex items-center justify-between text-xs">
                      <span className="text-[#78716C] font-mono text-[10px]">{rev.date}</span>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleToggleApproveReview(rev.id)}
                          disabled={rev.hasMedicalClaims}
                          className={`px-3 py-1.5 rounded-lg font-medium text-xs ${
                            rev.hasMedicalClaims
                              ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                              : rev.isApproved
                              ? 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                              : 'bg-[#0F172A] text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          {rev.isApproved ? 'Hide Review' : 'Approve for Public'}
                        </button>

                        <button
                          onClick={() => handleDeleteReview(rev.id)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: SERVICES & PRICING */}
          {activeTab === 'services' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E8E2D8]">
                <div>
                  <h3 className="text-xl font-serif font-bold text-[#0F172A]">
                    Services, Plans & Pricing Configuration
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Edit pricing below, then select Save Changes to publish it. Other portals receive saved changes automatically.
                  </p>
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-mono text-emerald-800 self-start sm:self-auto">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Saved changes sync to visitors</span>
                </div>
              </div>

              <div className="space-y-6">
                {services.map((s) => (
                  <div key={s.id} className="p-6 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <span className="font-mono text-xs text-[#A87F32] font-semibold">{s.code}</span>
                        <h4 className="text-xl font-serif font-bold text-[#0F172A]">{s.name}</h4>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-[#64748B]">Current: {s.duration} · {formatVisionINR(s.price)}</span>
                          <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded border ${
                            s.isActive
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-gray-100 text-gray-600 border-gray-200'
                          }`}>
                            {s.isActive ? 'Active in Directory' : 'Archived'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {/* Duration Control */}
                        <div className="flex items-center gap-1.5 text-xs bg-white p-2 rounded-xl border border-[#E8E2D8]">
                          <span className="text-[#64748B] font-medium">Duration:</span>
                          <select
                            value={s.durationMinutes || 60}
                            onChange={(e) => handleUpdateServiceDuration(s.id, parseInt(e.target.value, 10))}
                            className="bg-transparent font-mono text-xs font-semibold text-[#0F172A] focus:outline-none cursor-pointer"
                          >
                            <option value={30}>30 min</option>
                            <option value={45}>45 min</option>
                            <option value={60}>60 min</option>
                            <option value={75}>75 min</option>
                            <option value={90}>90 min</option>
                            <option value={120}>120 min</option>
                          </select>
                        </div>

                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white border border-[#E8E2D8] rounded-xl p-4">
                      {(['original', 'discounted', 'festive'] as const).map(tier => {
                        const pricing = getPriceDraft(s);
                        return <label key={tier} className="text-xs font-semibold text-[#526071] capitalize">
                          {tier} price (₹)
                          <input aria-label={tier + ' price for ' + s.name} type="number" min={0} step={1} value={pricing?.[tier] ?? s.price}
                            onChange={e => updateVisionPrice(s, { [tier]: Number(e.target.value) })}
                            className="block mt-1 w-full rounded-lg border border-[#E8E2D8] p-2 text-[#0F172A]" />
                          {tier !== 'festive' && <span className="flex gap-2 items-center mt-2 font-normal normal-case">
                            <input type="checkbox" checked={tier === 'original' ? !!pricing?.showOriginal : !!pricing?.showDiscounted}
                              onChange={e => updateVisionPrice(s, tier === 'original' ? { showOriginal: e.target.checked } : { showDiscounted: e.target.checked })} /> Strike through
                          </span>}
                        </label>;
                      })}
                      <label className="text-xs font-semibold text-[#526071]">Active selling price
                        <select value={getPriceDraft(s).activeTier ?? 'discounted'} onChange={e => updateVisionPrice(s, { activeTier: e.target.value as 'original' | 'discounted' | 'festive' })} className="block mt-1 w-full rounded-lg border border-[#E8E2D8] p-2">
                          <option value="original">Original</option><option value="discounted">Discounted</option><option value="festive">Festive</option>
                        </select>
                      </label>
                      <label className="text-xs font-semibold text-[#526071]">Booking button text
                        <input value={getPriceDraft(s).buttonLabel}
                          maxLength={60} onChange={e => updateVisionPrice(s, { buttonLabel: e.target.value })}
                          className="block mt-1 w-full rounded-lg border border-[#E8E2D8] p-2" />
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-[#526071]">
                        <input type="checkbox" checked={getPriceDraft(s).serviceEnabled}
                          onChange={e => updateVisionPrice(s, { serviceEnabled: e.target.checked })} /> Service enabled
                      </label>
                      <div className="text-xs text-[#526071]">Frontend preview: {formatVisionINR(visionPriceDisplay(getPriceDraft(s)).amount)}</div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-3">
                      {priceDrafts[s.id] && <span className="text-xs text-amber-700">Unsaved changes</span>}
                      <button type="button" disabled={!priceDrafts[s.id] || savingPriceId !== null} onClick={() => saveVisionPrice(s)} className="rounded-xl bg-[#0F172A] px-5 py-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 hover:bg-[#1E293B]">
                        {savingPriceId === s.id ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                    <p className="text-xs text-[#526071]">{s.shortDesc}</p>

                    <div className="pt-2 border-t border-[#E8E2D8]/60 flex items-center justify-between text-[11px] text-[#78716C]">
                      <span>Includes: {s.includes.slice(0, 2).join(' · ')}...</span>
                      <span className="font-mono text-[10px] text-[#A87F32]">
                        Pricing is published only after Save Changes
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: BOOKINGS & REFUNDS */}
          {activeTab === 'bookings' && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-[#dce9e9] p-5 space-y-4">
                <div><h2 className="text-xl font-bold text-[#183039]">Bookings & Consultations</h2><p className="text-xs text-[#607982] mt-1">Review bookings and payment exceptions. During testing, payments use your supplied QR and require manual verification; Razorpay is planned for launch.</p></div>
                <div className="grid grid-cols-3 gap-2">{[
                  { label: 'Upcoming', count: bookings.filter(b => b.status === 'confirmed' && b.date >= new Date().toISOString().slice(0,10)).length },
                  { label: 'Unassigned', count: bookings.filter(b => b.status === 'confirmed' && isUnassigned(b)).length },
                  { label: 'Needs Action', count: bookings.filter(needsReview).length }
                ].map(metric => <div key={metric.label} className="rounded-xl bg-[#f1f8f7] p-3"><div className="text-xl font-bold text-[#183039]">{metric.count}</div><div className="text-[11px] text-[#607982]">{metric.label}</div></div>)}</div>
                <label className="block"><span className="sr-only">Search bookings</span><input value={bookingSearch} onChange={e => setBookingSearch(e.target.value)} placeholder="Search booking ID, client or service" className="w-full rounded-xl border border-[#c9dfdf] px-3 py-2.5 text-sm focus:outline-[#087e80]"/></label>
                <div className="flex flex-wrap gap-2">{['all','upcoming','unassigned','pending','needs-action','completed','cancelled'].map(filter => <button type="button" key={filter} onClick={() => setBookingFilter(filter)} aria-pressed={bookingFilter === filter} className={`capitalize rounded-full px-3 py-1.5 text-xs font-semibold ${bookingFilter === filter ? 'bg-[#087e80] text-white' : 'bg-[#eaf5f4] text-[#49646c]'}`} >{filter === 'pending' ? 'Payment pending' : filter === 'needs-action' ? 'Needs action' : filter}</button>)}</div>
                <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="text-[#607982] border-b border-[#dce9e9]"><th className="p-3">Booking / Client</th><th className="p-3">Service</th><th className="p-3">Date / Time</th><th className="p-3">Practitioner</th><th className="p-3">Payment</th><th className="p-3">Status</th><th className="p-3">Details</th></tr></thead><tbody className="divide-y divide-[#e7eeee]">{[...bookings].filter(b => {
                  const q = bookingSearch.trim().toLowerCase();
                  const matchesSearch = !q || [b.id,b.clientName,b.serviceName,b.serviceCode].some(v => v.toLowerCase().includes(q));
                  const matchesFilter = bookingFilter === 'all' || (bookingFilter === 'upcoming' && b.status === 'confirmed' && b.date >= new Date().toISOString().slice(0,10)) || (bookingFilter === 'unassigned' && b.status === 'confirmed' && isUnassigned(b)) || (bookingFilter === 'pending' && b.paymentStatus === 'pending') || (bookingFilter === 'needs-action' && needsReview(b)) || b.status === bookingFilter;
                  return matchesSearch && matchesFilter;
                }).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).map(b => <tr key={b.id} className="hover:bg-[#f5faf9]"><td className="p-3"><div className="font-semibold">{b.clientName}</div><div className="text-[10px] text-[#607982]">{b.id}</div></td><td className="p-3">{b.serviceName}</td><td className="p-3">{b.date} · {b.timeSlot}</td><td className="p-3">{isUnassigned(b) ? 'Unassigned' : b.affiliateName}</td><td className="p-3 capitalize">{b.paymentStatus}</td><td className="p-3 capitalize">{b.status}</td><td className="p-3"><button type="button" onClick={() => setSelectedBookingId(b.id)} className="font-semibold text-[#087e80] hover:underline">View</button></td></tr>)}</tbody></table></div>
              </div>
              {selectedBookingId && (() => {
                const b = bookings.find(item => item.id === selectedBookingId);
                return b ? <div role="dialog" aria-modal="true" aria-label="Booking details" className="fixed inset-0 z-50 flex justify-end bg-[#102f35]/50"><div className="bg-white h-full w-full sm:max-w-lg overflow-y-auto shadow-2xl p-6 space-y-5">
                  <div className="flex items-center justify-between"><h3 className="text-lg font-bold text-[#183039]">Booking Details</h3><button type="button" onClick={() => setSelectedBookingId(null)} className="rounded-lg border px-3 py-1.5 text-xs">Close</button></div>
                  <dl className="space-y-3 text-sm">{[['Booking ID',b.id],['Client',b.clientName],['Service',b.serviceName],['Appointment',b.date + ' · ' + b.timeSlot],['Practitioner',isUnassigned(b) ? 'Not assigned' : b.affiliateName],['Booking status',b.status],['Payment status',b.paymentStatus],['Recorded amount',String(b.amount) + ' (currency unverified)'],['Consent version',b.consentSnapshot?.version || 'Not recorded'],['Consent accepted',b.consentSnapshot?.agreedAt || 'Not recorded'],['Consent disclaimer',b.consentSnapshot?.disclaimerAcknowledged ? 'Acknowledged in record' : 'Not acknowledged in record']].map(([label,value]) => <div key={label} className="border-b border-[#e7eeee] pb-2"><dt className="text-xs text-[#607982]">{label}</dt><dd className="font-medium text-[#183039] break-words">{value}</dd></div>)}</dl>
                  <p className="rounded-lg bg-[#eaf5f4] p-3 text-xs text-[#48666c]">Testing mode: manual QR / UPI payments. Verify the receipt independently in the bank or UPI account; screenshots and transaction IDs alone are not proof. This view is read-only pending secure backend workflows.</p>
                </div></div> : null;
              })()}
            </div>
          )}

          {/* TAB 6: CLIENTS & ASSIGNMENTS */}
          {activeTab === 'clients' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              <h3 className="text-xl font-serif font-bold text-[#0F172A] pb-3 border-b border-[#E8E2D8]">
                Client Roster & Practitioner Assignment
              </h3>

              <div className="space-y-4">
                {users
                  .filter((u) => u.role === 'client')
                  .map((c) => {
                    const currentAffiliate = users.find((u) => u.id === c.assignedAffiliateId);
                    return (
                      <div
                        key={c.id}
                        className="p-5 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                      >
                        <div>
                          <div className="font-bold text-[#0F172A] text-sm">{c.name}</div>
                          <div className="text-[#64748B]">{c.email} · {c.phone}</div>
                          <div className="mt-1 text-[#78716C]">
                            Birth: {c.birthDate} {c.birthTime} ({c.birthCity}) · Consent: {c.consentGiven && !c.consentWithdrawn ? 'Active' : 'Withdrawn'}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-[#64748B]">Assigned Practitioner:</span>
                          <select
                            value={c.assignedAffiliateId || ''}
                            onChange={(e) => handleAssignClient(c.id, e.target.value)}
                            className="p-2 rounded-lg border border-[#E8E2D8] bg-white text-xs"
                          >
                            <option value="">Unassigned</option>
                            {users
                              .filter((u) => u.role === 'affiliate')
                              .map((aff) => (
                                <option key={aff.id} value={aff.id}>
                                  {aff.name}
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* TAB 7: AFFILIATE PRACTITIONER MANAGEMENT & WORKLOAD SUB-PANEL */}
          {activeTab === 'affiliates' && (
            <AffiliatesManagementPanel
              users={users}
              bookings={bookings}
              bulletins={bulletins}
              payouts={payouts}
              workloadSummary={workloadSummary}
              onAddAffiliate={() => setShowAddAffiliateModal(true)}
              onEditAffiliate={(aff) => {
                setEditingAffiliate(aff);
                setShowEditAffiliateModal(true);
              }}
              onDeactivateAffiliate={(aff) => {
                setTargetRemoveAffiliate(aff);
                setShowRemoveAffiliateModal(true);
              }}
              onReactivateAffiliate={(aff) => {
                PracticeStore.updateAffiliate(aff.id, { activeStatus: 'active' });
                soundSynth.playCelestialChime();
                showToast(`${aff.name} has been reactivated to active status.`);
                loadAllData();
              }}
              onSendPayout={(affiliateId) => {
                setPreselectedPayoutAffiliateId(affiliateId);
                setShowPayoutModal(true);
              }}
              onBroadcast={() => setShowBroadcastModal(true)}
              onRefreshData={() => loadAllData()}
              onShowToast={(msg) => showToast(msg)}
            />
          )}

          {/* TAB 8: PAYMENTS & PARTNER DISBURSEMENTS */}
          {activeTab === 'payments' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8E2D8]">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    <span className="text-[10px] uppercase tracking-widest text-emerald-800 font-bold">
                      Treasury & Disbursements
                    </span>
                  </div>
                  <h3 className="text-xl font-serif font-bold text-[#0F172A] mt-0.5">
                    Partner Honoraria & Payout Ledger
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Calculate commissions, disburse payouts via verified channels (Wise, Direct Wire, Stripe, PayPal), and maintain audit-certified records.
                  </p>
                </div>

                <button
                  onClick={() => {
                    setPreselectedPayoutAffiliateId(undefined);
                    setShowPayoutModal(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-bold hover:bg-emerald-900 transition-colors flex items-center gap-2 shadow-xs"
                >
                  <DollarSign className="w-4 h-4" />
                  <span>Send Partner Payout</span>
                </button>
              </div>

              {/* Financial Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E8E2D8]">
                  <span className="text-xs text-[#78716C]">Gross Consultations Settled</span>
                  <div className="text-2xl font-serif font-bold text-[#0F172A] mt-1">
                    ${totalRevenue.toLocaleString()} USD
                  </div>
                  <span className="text-[11px] text-emerald-700">Payment verification requires reconciliation</span>
                </div>

                <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E8E2D8]">
                  <span className="text-xs text-[#78716C]">Total Honoraria Disbursed</span>
                  <div className="text-2xl font-serif font-bold text-[#0F172A] mt-1">
                    ${workloadSummary.totalPaidOut.toLocaleString()} USD
                  </div>
                  <span className="text-[11px] text-[#78716C]">Across all payout rails</span>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200">
                  <span className="text-xs text-amber-900 font-medium">Pending Payout Liabilities</span>
                  <div className="text-2xl font-serif font-bold text-amber-900 mt-1">
                    ${workloadSummary.totalPendingPayouts.toLocaleString()} USD
                  </div>
                  <span className="text-[11px] text-amber-700">Due for completed readings</span>
                </div>
              </div>

              {/* Partner Balances & Payout Action Table */}
              <div className="space-y-3">
                <h4 className="font-serif font-bold text-base text-[#0F172A]">
                  Partner Commission Balances
                </h4>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#E8E2D8] text-[#78716C] uppercase tracking-wider text-[10px]">
                        <th className="py-2.5 px-3">Practitioner</th>
                        <th className="py-2.5 px-3">Commission Rate</th>
                        <th className="py-2.5 px-3">Total Earned</th>
                        <th className="py-2.5 px-3">Total Paid Out</th>
                        <th className="py-2.5 px-3">Unpaid Balance Due</th>
                        <th className="py-2.5 px-3">Preferred Payout Rail</th>
                        <th className="py-2.5 px-3 text-right">Disburse Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E2D8]/60">
                      {workloadSummary.affiliateMetrics.map((m) => {
                        const aff = m.affiliate;
                        return (
                          <tr key={aff.id} className="hover:bg-[#FAF8F5]">
                            <td className="py-3 px-3">
                              <div className="font-bold text-[#0F172A]">{aff.name}</div>
                              <div className="text-[10px] text-[#64748B]">{aff.email}</div>
                            </td>

                            <td className="py-3 px-3 font-mono">
                              {((aff.commissionRate || 0.25) * 100).toFixed(0)}%
                            </td>

                            <td className="py-3 px-3 font-mono font-semibold text-[#0F172A]">
                              ${m.earnedCommission} USD
                            </td>

                            <td className="py-3 px-3 font-mono text-[#64748B]">
                              ${m.paidOut} USD
                            </td>

                            <td className="py-3 px-3">
                              <span
                                className={`px-2 py-0.5 rounded font-mono font-bold text-[11px] ${
                                  m.pendingPayout > 0
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                    : 'bg-gray-100 text-gray-700'
                                }`}
                              >
                                ${m.pendingPayout} USD
                              </span>
                            </td>

                            <td className="py-3 px-3">
                              <div className="uppercase font-semibold text-[10px] text-[#0F172A]">
                                {aff.payoutMethodPreference || 'wise'}
                              </div>
                              <div className="text-[10px] text-[#78716C] font-mono truncate max-w-xs">
                                {aff.payoutAccountDetails || aff.email}
                              </div>
                            </td>

                            <td className="py-3 px-3 text-right">
                              <button
                                onClick={() => {
                                  setPreselectedPayoutAffiliateId(aff.id);
                                  setShowPayoutModal(true);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-emerald-800 text-white font-semibold hover:bg-emerald-900 transition-colors text-xs"
                              >
                                Disburse
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payout Transactions History Table */}
              <div className="space-y-3 pt-4 border-t border-[#E8E2D8]">
                <div className="flex items-center justify-between">
                  <h4 className="font-serif font-bold text-base text-[#0F172A]">
                    Historical Disbursement Records
                  </h4>
                  <span className="text-xs text-[#64748B] font-mono">
                    {payouts.length} Settled Transactions
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#E8E2D8] text-[#78716C] uppercase tracking-wider text-[10px]">
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Partner</th>
                        <th className="py-2.5 px-3">Amount</th>
                        <th className="py-2.5 px-3">Method & Details</th>
                        <th className="py-2.5 px-3">Reference / Batch ID</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E2D8]/60">
                      {payouts.map((p) => (
                        <tr key={p.id} className="hover:bg-[#FAF8F5]">
                          <td className="py-3 px-3 font-mono text-[#64748B]">
                            {new Date(p.createdAt).toLocaleDateString()}
                          </td>

                          <td className="py-3 px-3 font-semibold text-[#0F172A]">
                            {p.affiliateName}
                          </td>

                          <td className="py-3 px-3 font-mono font-bold text-emerald-800">
                            ${p.amount.toLocaleString()} {p.currency}
                          </td>

                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded bg-[#FAF3E3] text-[#7A5B20] border border-[#C59B4B]/30 uppercase text-[10px] font-bold">
                              {p.method.replace('_', ' ')}
                            </span>
                            <div className="text-[10px] text-[#78716C] font-mono mt-0.5 truncate max-w-xs">
                              {p.methodDetails}
                            </div>
                          </td>

                          <td className="py-3 px-3 font-mono text-[11px] text-[#0F172A]">
                            {p.referenceId}
                          </td>

                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-mono uppercase">
                              {p.status}
                            </span>
                          </td>

                          <td className="py-3 px-3 text-[#526071] text-[11px]">
                            {p.notes || 'Honoraria settlement'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 9: ASTROLOGY WORKSPACE (UNRESTRICTED) */}
          {activeTab === 'astrology' && (
            <div className="space-y-6">
              <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 shadow-sm flex items-center justify-between">
                <div>
                  <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-mono text-emerald-800 mb-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>Validated Sidereal Calculation Engine — Lahiri Ayanamsha</span>
                  </div>
                  <h3 className="text-xl font-serif font-bold text-[#0F172A]">
                    Master Astrology Workspace (Local Calculation Engine)
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Executive inspection of client Sidereal Kundalis with constitutional temperament overlays.
                  </p>
                </div>

                <select
                  value={astrologyClientId}
                  onChange={(e) => setAstrologyClientId(e.target.value)}
                  className="p-2 rounded-lg border border-[#E8E2D8] bg-[#FAF8F5] text-xs font-semibold"
                >
                  {users
                    .filter((u) => u.role === 'client')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.birthCity})
                      </option>
                    ))}
                </select>
              </div>

              {chartRes?.success && chartRes.chart && (
                <div className="space-y-6">
                  <InteractiveKundali data={chartRes.chart} reducedMotion={reducedMotion} />
                  <PlanetaryMatrix
                    planets={chartRes.chart.planets}
                    ascendant={chartRes.chart.ascendant}
                    reducedMotion={reducedMotion}
                  />
                  <DashaTransitTimeline data={chartRes.chart} reducedMotion={reducedMotion} />
                </div>
              )}
            </div>
          )}

          {/* TAB 10: KNOWLEDGE CENTRE */}
          {activeTab === 'knowledge' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[#E8E2D8]">
                <div>
                  <h3 className="text-xl font-serif font-bold text-[#0F172A]">
                    Internal Shastric Library & Study Notes
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Study notes, reading templates, and clinical boundary manuals for internal practice use.
                  </p>
                </div>
              </div>

              {/* Add Study Note Form */}
              <form onSubmit={handleCreateKnowledgeNote} className="p-5 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8] space-y-3 text-xs">
                <span className="font-semibold uppercase tracking-wider text-[#A87F32] text-[10px] block">
                  Add New Study Note
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="Treatise or Template Title..."
                    value={newNoteTitle}
                    onChange={(e) => setNewNoteTitle(e.target.value)}
                    className="p-2 rounded-lg border border-[#E8E2D8] bg-white"
                  />
                  <select
                    value={newNoteCategory}
                    onChange={(e) => setNewNoteCategory(e.target.value as KnowledgeNote['category'])}
                    className="p-2 rounded-lg border border-[#E8E2D8] bg-white"
                  >
                    <option value="Medical Astrology Principles">Medical Astrology Principles</option>
                    <option value="Reading Templates">Reading Templates</option>
                    <option value="Ethical Guidelines">Ethical Guidelines</option>
                    <option value="Cartomancy Synergies">Cartomancy Synergies</option>
                  </select>
                </div>
                <textarea
                  rows={3}
                  placeholder="Record your research insights, planetary correlations, or reading script..."
                  value={newNoteContent}
                  onChange={(e) => setNewNoteContent(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-[#E8E2D8] bg-white"
                />
                <div className="text-right">
                  <button type="submit" className="px-4 py-2 bg-[#0F172A] text-white rounded-lg font-medium hover:bg-[#1E293B]">
                    Publish to Knowledge Centre
                  </button>
                </div>
              </form>

              {/* Notes List */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {knowledgeNotes.map((kn) => (
                  <div key={kn.id} className="p-5 bg-[#FAF8F5] rounded-2xl border border-[#E8E2D8] space-y-2 text-xs">
                    <div className="flex items-center justify-between text-[10px] text-[#A87F32] font-semibold">
                      <span>{kn.category}</span>
                      <span className="text-[#94A3B8] font-mono">{kn.updatedAt}</span>
                    </div>
                    <h4 className="font-serif font-bold text-base text-[#0F172A]">{kn.title}</h4>
                    <p className="text-[#526071] leading-relaxed">{kn.content}</p>
                    <div className="text-[10px] text-[#94A3B8] pt-2 border-t border-[#E8E2D8]/60">
                      Author: {kn.author}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 11: RESEARCH WORKSPACE (ADMIN-ONLY & DE-IDENTIFIED) */}
          {activeTab === 'research' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              {/* Mandatory Research Screen Disclaimer */}
              <div className="p-5 rounded-2xl bg-[#0F172A] text-white border border-[#334155] space-y-2">
                <div className="flex items-center gap-2 text-[#C59B4B] font-bold text-xs uppercase tracking-wider">
                  <Activity className="w-4 h-4" />
                  <span>Research Regulatory Notice</span>
                </div>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  “Research use only. This workspace does not provide medical diagnosis, treatment recommendations, or clinical decision support.”
                </p>
              </div>

              {/* Study Protocol Card */}
              <div className="p-6 bg-[#FAF8F5] rounded-2xl border border-[#E8E2D8] space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-[#A87F32] font-semibold">
                    Protocol: {researchStudy.protocolNumber}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-[10px]">
                    Status: {researchStudy.status}
                  </span>
                </div>
                <h4 className="font-serif font-bold text-lg text-[#0F172A]">
                  {researchStudy.title}
                </h4>
                <p className="text-[#526071] leading-relaxed">
                  <strong>Hypothesis:</strong> {researchStudy.hypothesis}
                </p>
                <div className="text-[11px] text-[#78716C] pt-2 border-t border-[#E8E2D8]/60">
                  Lead Researcher: {researchStudy.leadResearcher} · Sample Size: {researchStudy.sampleSize} participants
                </div>
              </div>

              {/* De-identified Participants Table */}
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-[#E8E2D8]">
                  <h4 className="font-serif font-bold text-base text-[#0F172A]">
                    De-Identified Participant Records ({researchParticipants.filter(p => !p.withdrawn).length} Active)
                  </h4>

                  <button
                    onClick={handleExportResearchCSV}
                    className="px-3 py-1.5 bg-white border border-[#E8E2D8] hover:border-[#C59B4B] text-xs font-medium rounded-lg flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#C59B4B]" />
                    <span>Export Anonymized CSV</span>
                  </button>
                </div>

                <div className="mt-4 space-y-3">
                  {researchParticipants.map((rp) => (
                    <div
                      key={rp.id}
                      className={`p-4 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        rp.withdrawn ? 'bg-gray-100 text-gray-500 border-gray-200' : 'bg-[#FCFBF9] border-[#E8E2D8]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#0F172A]">{rp.deidentifiedId}</span>
                          <span className="text-[#78716C]">Intake: {rp.intakeDate}</span>
                          {rp.withdrawn && (
                            <span className="text-[10px] text-red-700 bg-red-50 border border-red-200 px-1.5 rounded">
                              Consent Withdrawn
                            </span>
                          )}
                        </div>
                        <div className="text-[#526071] mt-1">
                          <strong>Astrological Variables:</strong> {rp.primaryAstrologicalSignatures.join(', ')}
                        </div>
                        <div className="text-[#526071] mt-0.5">
                          <strong>Outcome:</strong> {rp.verifiedOutcomeCategory} ({rp.outcomeSource})
                        </div>
                      </div>

                      {!rp.withdrawn && (
                        <button
                          onClick={() => handleWithdrawParticipant(rp.id)}
                          className="px-2.5 py-1 text-[11px] text-red-700 border border-red-200 hover:bg-red-50 rounded-lg shrink-0"
                        >
                          Withdraw Participant
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 12: SECURITY AUDIT LOG */}
          {activeTab === 'audit' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[#E8E2D8]">
                <div>
                  <h3 className="text-xl font-serif font-bold text-[#0F172A]">
                    Security Audit & Consent Event Stream
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Immutable practice activity record of verified logins, chart generations, and consent events.
                  </p>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search activity records..."
                    value={searchAudit}
                    onChange={(e) => setSearchAudit(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      log.isSensitive ? 'bg-[#FAF8F5] border-[#C59B4B]/40' : 'bg-[#FCFBF9] border-[#E8E2D8]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-bold text-[#A87F32]">{log.action}</span>
                        <span className="font-semibold text-[#0F172A]">{log.actorName} ({log.actorRole})</span>
                        {log.isSensitive && (
                          <span className="text-[9px] bg-amber-50 text-amber-900 border border-amber-300 px-1 rounded">
                            Sensitive
                          </span>
                        )}
                      </div>
                      <p className="text-[#526071] mt-0.5">{log.details}</p>
                    </div>

                    <div className="text-right text-[10px] text-[#94A3B8] font-mono shrink-0">
                      <div>{new Date(log.timestamp).toLocaleString()}</div>
                      <div>IP: {log.ipAddress}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 13: SETTINGS & ADMIN PASSWORD */}
          {activeTab === 'settings' && (
            <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E8E2D8]">
                <div>
                  <div className="flex items-center gap-2">
                    <Key className="w-4 h-4 text-[#C59B4B]" />
                    <span className="text-[10px] uppercase tracking-widest text-[#C59B4B] font-bold">
                      Director Credentials & Access Control
                    </span>
                  </div>
                  <h3 className="text-xl font-serif font-bold text-[#0F172A] mt-1">
                    Admin Security & Password Management
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Manage the executive credentials used to access the Purva Phalguni Director Suite.
                  </p>
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-mono text-emerald-800 self-start sm:self-auto">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Salted SHA-256 Active</span>
                </div>
              </div>

              {/* Cryptographic Architecture Card */}
              <div className="p-4 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8] space-y-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#0F172A]">
                  <Lock className="w-4 h-4 text-[#C59B4B]" />
                  <span>How Passwords Are Protected</span>
                </div>
                <p className="text-[#526071] leading-relaxed">
                  Passwords in Purva Phalguni are never stored in plain text. Whenever you set or change a password, a <strong>128-bit cryptographically secure random salt</strong> is generated via <code className="bg-[#FAF3E3] text-[#7A5B20] px-1.5 py-0.5 rounded font-mono text-[11px]">crypto.getRandomValues</code>, combined with your password, and digested through <strong>SHA-256</strong>. Credential verifications utilize constant-time string comparisons to prevent timing attacks.
                </p>
              </div>

              {/* Success / Error Alerts */}
              {passwordSuccess && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs flex items-center gap-2.5 animate-in fade-in">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{passwordSuccess}</span>
                </div>
              )}

              {passwordError && (
                <div className="p-4 bg-red-50 border border-red-200 text-red-900 rounded-2xl text-xs flex items-center gap-2.5 animate-in fade-in">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}

              {/* Password Change Form */}
              <form onSubmit={handleUpdateAdminPassword} className="max-w-lg space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                    Current Admin Password
                  </label>
                  <input
                    type={showPasswordText ? 'text' : 'password'}
                    required
                    value={currentPasswordInput}
                    onChange={(e) => setCurrentPasswordInput(e.target.value)}
                    placeholder="Enter current password"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D8] bg-[#FAF8F5] text-xs text-[#0F172A] focus:outline-none focus:border-[#C59B4B]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#78716C]">
                      New Admin Password
                    </label>
                    <span className="text-[10px] text-[#94A3B8]">Minimum 8 characters</span>
                  </div>
                  <input
                    type={showPasswordText ? 'text' : 'password'}
                    required
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    placeholder="Enter new strong password"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D8] bg-[#FAF8F5] text-xs text-[#0F172A] focus:outline-none focus:border-[#C59B4B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type={showPasswordText ? 'text' : 'password'}
                    required
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    placeholder="Re-type new password"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D8] bg-[#FAF8F5] text-xs text-[#0F172A] focus:outline-none focus:border-[#C59B4B]"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setShowPasswordText(!showPasswordText)}
                    className="text-xs text-[#64748B] hover:text-[#0F172A] flex items-center gap-1.5"
                  >
                    {showPasswordText ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showPasswordText ? 'Hide password characters' : 'Show password characters'}</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isUpdatingPassword}
                    className="px-5 py-2.5 rounded-xl bg-[#0F172A] text-white text-xs font-semibold hover:bg-[#C59B4B] hover:text-[#0F172A] transition-colors flex items-center gap-2 shadow-sm disabled:opacity-50"
                  >
                    <Key className="w-3.5 h-3.5" />
                    <span>{isUpdatingPassword ? 'Hashing & Saving...' : 'Update Admin Password'}</span>
                  </button>
                </div>
              </form>

              {/* Account Security Information Grid */}
              <div className="pt-6 border-t border-[#E8E2D8] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E8E2D8]">
                  <span className="text-xs text-[#78716C]">Administrator Email</span>
                  <div className="font-semibold text-[#0F172A] mt-1">{admin.email}</div>
                  <span className="text-[10px] text-emerald-700">Root Executive Role</span>
                </div>

                <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E8E2D8]">
                  <span className="text-xs text-[#78716C]">Password Policy Status</span>
                  <div className="font-mono font-bold text-[#A87F32] mt-1">
                    {admin.passwordHash ? 'Custom Hash Saved' : 'Protected'}
                  </div>
                  <span className="text-[10px] text-[#78716C]">
                    {admin.passwordLastChanged ? `Changed: ${new Date(admin.passwordLastChanged).toLocaleDateString()}` : 'Initial state'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E8E2D8]">
                  <span className="text-xs text-[#78716C]">Digest Verification</span>
                  <div className="font-semibold text-emerald-800 mt-1">Salted SHA-256 Verified</div>
                  <span className="text-[10px] text-[#78716C]">Client-side zero knowledge</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Action Notification Toast */}
      {actionNotification && (
        <div className="fixed bottom-6 right-6 z-50 p-4 rounded-2xl bg-[#0F172A] text-white shadow-2xl border border-[#C59B4B]/40 text-xs flex items-center gap-3 animate-in fade-in slide-in-from-bottom-2">
          <CheckCircle2 className="w-5 h-5 text-[#C59B4B] shrink-0" />
          <span className="font-medium">{actionNotification}</span>
        </div>
      )}

      {/* Add Partner Modal */}
      <AddAffiliateModal
        isOpen={showAddAffiliateModal}
        onClose={() => setShowAddAffiliateModal(false)}
        onAdded={(newPartner) => {
          loadAllData();
          showToast(`Partner ${newPartner.name} onboarded successfully and synced to practice roster.`);
        }}
      />

      {/* Remove / Suspend Partner Modal */}
      <RemoveAffiliateModal
        isOpen={showRemoveAffiliateModal}
        affiliate={targetRemoveAffiliate}
        activeAffiliates={users.filter((u) => u.role === 'affiliate')}
        onClose={() => {
          setShowRemoveAffiliateModal(false);
          setTargetRemoveAffiliate(null);
        }}
        onRemoved={(res) => {
          loadAllData();
          showToast(
            res.reassignedCount > 0
              ? `Partner updated. ${res.reassignedCount} clients safely reassigned.`
              : `Partner status updated.`
          );
        }}
      />

      {/* Edit Partner Modal */}
      <EditAffiliateModal
        isOpen={showEditAffiliateModal}
        affiliate={editingAffiliate}
        onClose={() => {
          setShowEditAffiliateModal(false);
          setEditingAffiliate(null);
        }}
        onUpdated={() => {
          loadAllData();
          showToast('Partner credentials & commission rate updated.');
        }}
      />

      {/* Disburse Partner Payout Modal */}
      <PartnerPayoutModal
        isOpen={showPayoutModal}
        affiliates={users.filter((u) => u.role === 'affiliate')}
        preselectedAffiliateId={preselectedPayoutAffiliateId}
        onClose={() => {
          setShowPayoutModal(false);
          setPreselectedPayoutAffiliateId(undefined);
        }}
        onPayoutProcessed={(p) => {
          loadAllData();
          showToast(`Disbursed $${p.amount} USD to ${p.affiliateName} (Ref: ${p.referenceId}).`);
        }}
      />

      {/* Broadcast Practice Update Modal */}
      <PracticeBroadcastModal
        isOpen={showBroadcastModal}
        affiliates={users.filter((u) => u.role === 'affiliate')}
        onClose={() => setShowBroadcastModal(false)}
        onPublished={() => {
          loadAllData();
          showToast('Practice update broadcast live to all practitioner consoles.');
        }}
      />
    </div>
  );
};
