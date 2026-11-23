import { AdminModalDialog } from "./BookingDetailsDialog";
import React, { useState } from 'react';
import {
  UserProfile,
  PayoutMethod,
  PractitionerRoleTier,
  PractitionerPermissions,
  ROLE_PERMISSION_DEFAULTS,
  PRACTITIONER_ROLE_LABELS,
  PRACTITIONER_ROLE_DESCRIPTIONS
} from '../../types/practice';
import { PracticeStore } from '../../services/store';
import { soundSynth } from '../../utils/soundAmbience';
import {
  X,
  UserPlus,
  Sparkles,
  CreditCard,
  Building,
  Mail,
  Phone,
  ShieldCheck,
  CheckCircle2,
  Lock,
  Sliders,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

interface AddAffiliateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdded: (newAffiliate: UserProfile) => void;
}

export const AddAffiliateModal: React.FC<AddAffiliateModalProps> = ({
  isOpen,
  onClose,
  onAdded
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('Sidereal Parashari & Constitutional Chronobiology');
  const [bio, setBio] = useState('');
  const [affiliateCode, setAffiliateCode] = useState('');
  const [commissionRatePercent, setCommissionRatePercent] = useState('25');
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('wise');
  const [payoutDetails, setPayoutDetails] = useState('');
  const [workCapacity, setWorkCapacity] = useState('8 sessions / week');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  // Role Tier & Role-Based Permissions
  const [roleTier, setRoleTier] = useState<PractitionerRoleTier>('associate_astrologer');
  const [permissions, setPermissions] = useState<PractitionerPermissions>({
    ...ROLE_PERMISSION_DEFAULTS.associate_astrologer
  });
  const [showCustomPermissions, setShowCustomPermissions] = useState(false);

  if (!isOpen) return null;

  const handleNameChange = (val: string) => {
    setName(val);
    if (!affiliateCode) {
      const code = val
        .replace(/[^a-zA-Z]/g, '')
        .toUpperCase()
        .slice(0, 8);
      if (code) setAffiliateCode(code + '20');
    }
  };

  const handleRoleChange = (newTier: PractitionerRoleTier) => {
    setRoleTier(newTier);
    setPermissions({ ...ROLE_PERMISSION_DEFAULTS[newTier] });
    soundSynth.playSoftTap();
  };

  const togglePermission = (key: keyof PractitionerPermissions) => {
    setPermissions((prev) => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (saving) return;
    if (!PracticeStore.hasAdministrationConnection) {
      setErrorMsg('Connect to the authorized administration service before adding a practitioner.');
      return;
    }

    if (!name.trim()) {
      setErrorMsg('Please specify the partner practitioner\'s full legal or professional name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Please provide a valid professional email address.');
      return;
    }
    if (!affiliateCode.trim()) {
      setErrorMsg('Please enter a unique tracking code.');
      return;
    }

    const rate = Math.max(0.05, Math.min(0.9, (parseFloat(commissionRatePercent) || 25) / 100));

    setSaving(true);
    try {
    const newPartner = PracticeStore.addAffiliate({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim() || undefined,
      specialty: specialty.trim(),
      bio: bio.trim() || undefined,
      affiliateCode: affiliateCode.trim().toUpperCase(),
      commissionRate: rate,
      activeStatus: 'active',
      practitionerRole: roleTier,
      permissions,
      payoutMethodPreference: payoutMethod,
      payoutAccountDetails: payoutDetails.trim() || undefined,
      workCapacity: workCapacity.trim()
    });

    await PracticeStore.waitForAdministration();
    if (PracticeStore.hasPendingAdministration) throw new Error('Save is pending.');
    soundSynth.playCelestialChime();
    onAdded(newPartner);
    onClose();
    } catch {
      setErrorMsg('Practitioner profile was not confirmed saved. Review the administration status before retrying.');
    } finally { setSaving(false); }
  };

  return (
    <AdminModalDialog label="Add practitioner" centered onClose={onClose}>
      <div className="bg-white rounded-3xl border border-[#E8E2D8] max-w-2xl w-full p-6 sm:p-8 shadow-2xl relative max-h-[92vh] overflow-y-auto">
        <button type="button" aria-label="Close add practitioner"
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-full text-[#64748B] hover:text-[#0F172A] hover:bg-[#FAF8F5] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-2 pr-12">
          <div className="w-9 h-9 rounded-xl bg-[#FAF3E3] border border-[#C59B4B]/30 flex items-center justify-center text-[#C59B4B]">
            <UserPlus className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-serif font-bold text-[#0F172A]">
              Add New Affiliate Practitioner
            </h3>
            <p className="text-xs text-[#64748B]">
              Save a practitioner profile and configure practice scope and role-based permissions.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div role="alert" className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4 text-xs">
          {/* Identity Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="addaffiliatemodal-field-1" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                Full Legal / Professional Name *
              </label>
              <input id="addaffiliatemodal-field-1"
                type="text"
                required
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Practitioner name"
                className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
              />
            </div>

            <div>
              <label htmlFor="addaffiliatemodal-field-2" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                Professional Email Address *
              </label>
              <input id="addaffiliatemodal-field-2"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.org"
                className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="addaffiliatemodal-field-3" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                Direct Contact Phone
              </label>
              <input id="addaffiliatemodal-field-3"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone number with country code"
                className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
              />
            </div>

            <div>
              <label htmlFor="addaffiliatemodal-field-4" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                Primary Practice Specialty *
              </label>
              <input id="addaffiliatemodal-field-4"
                type="text"
                required
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="e.g. Sidereal Parashari & Somatic Chronobiology"
                className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
              />
            </div>
          </div>

          {/* ROLE-BASED PERMISSION SETTINGS */}
          <div className="pt-3 border-t border-[#E8E2D8] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <label className="block font-semibold uppercase tracking-wider text-[#0F172A] text-[10px]">
                  Practitioner Role Tier &amp; Clinical Authority *
                </label>
                <p className="text-[11px] text-[#64748B]">
                  Sets default operational and clinical permissions across the practice.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomPermissions(!showCustomPermissions)}
                className="text-[11px] text-[#C59B4B] font-semibold hover:underline flex items-center gap-1"
              >
                <span>{showCustomPermissions ? 'Hide Granular Matrix' : 'Customize Granular Matrix'}</span>
                {showCustomPermissions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Role Tier Selector Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(
                [
                  'senior_astrologer',
                  'associate_astrologer',
                  'cartomancy_specialist',
                  'apprentice_fellow'
                ] as PractitionerRoleTier[]
              ).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => handleRoleChange(tier)}
                  className={`p-3 rounded-2xl border text-left transition-all ${
                    roleTier === tier
                      ? 'border-[#C59B4B] bg-[#FAF3E3]/60 text-[#0F172A] ring-1 ring-[#C59B4B]'
                      : 'border-[#E8E2D8] bg-[#FCFBF9] text-[#64748B] hover:bg-white hover:border-[#C59B4B]/40'
                  }`}
                >
                  <div className="font-bold text-xs text-[#0F172A] flex items-center justify-between">
                    <span>{PRACTITIONER_ROLE_LABELS[tier]}</span>
                    {roleTier === tier && <CheckCircle2 className="w-4 h-4 text-[#C59B4B]" />}
                  </div>
                  <div className="text-[11px] text-[#78716C] mt-1 line-clamp-2">
                    {PRACTITIONER_ROLE_DESCRIPTIONS[tier]}
                  </div>
                </button>
              ))}
            </div>

            {/* Granular Permission Toggles */}
            {showCustomPermissions && (
              <div className="p-3.5 rounded-2xl bg-[#FCFBF9] border border-[#E8E2D8] space-y-2.5 animate-in fade-in">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F172A] block mb-1">
                  Granular Permission Overrides for {PRACTITIONER_ROLE_LABELS[roleTier]}
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-[#E8E2D8] cursor-pointer hover:border-[#C59B4B]/60">
                    <input
                      type="checkbox"
                      checked={permissions.canAccessJHoraEngine}
                      onChange={() => togglePermission('canAccessJHoraEngine')}
                      className="rounded text-[#C59B4B] focus:ring-[#C59B4B]"
                    />
                    <span className="text-[11px] text-[#0F172A] font-medium">
                      JHora Sidereal &amp; Varga Engine
                    </span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-[#E8E2D8] cursor-pointer hover:border-[#C59B4B]/60">
                    <input
                      type="checkbox"
                      checked={permissions.canSuggestRemedies}
                      onChange={() => togglePermission('canSuggestRemedies')}
                      className="rounded text-[#C59B4B] focus:ring-[#C59B4B]"
                    />
                    <span className="text-[11px] text-[#0F172A] font-medium">
                      Suggest Contemplative Practices (Upayas)
                    </span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-[#E8E2D8] cursor-pointer hover:border-[#C59B4B]/60">
                    <input
                      type="checkbox"
                      checked={permissions.canDirectMessageClients}
                      onChange={() => togglePermission('canDirectMessageClients')}
                      className="rounded text-[#C59B4B] focus:ring-[#C59B4B]"
                    />
                    <span className="text-[11px] text-[#0F172A] font-medium">
                      Direct Client In-App Messaging
                    </span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-[#E8E2D8] cursor-pointer hover:border-[#C59B4B]/60">
                    <input
                      type="checkbox"
                      checked={permissions.canExportClientCharts}
                      onChange={() => togglePermission('canExportClientCharts')}
                      className="rounded text-[#C59B4B] focus:ring-[#C59B4B]"
                    />
                    <span className="text-[11px] text-[#0F172A] font-medium">
                      Export Natal &amp; Transit PDF Folios
                    </span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-[#E8E2D8] cursor-pointer hover:border-[#C59B4B]/60">
                    <input
                      type="checkbox"
                      checked={permissions.canPublishToSanctuaryNotes}
                      onChange={() => togglePermission('canPublishToSanctuaryNotes')}
                      className="rounded text-[#C59B4B] focus:ring-[#C59B4B]"
                    />
                    <span className="text-[11px] text-[#0F172A] font-medium">
                      Publish to Sanctuary Knowledge Base
                    </span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-[#E8E2D8] cursor-pointer hover:border-[#C59B4B]/60">
                    <input
                      type="checkbox"
                      checked={permissions.canViewUnassignedQueue}
                      onChange={() => togglePermission('canViewUnassignedQueue')}
                      className="rounded text-[#C59B4B] focus:ring-[#C59B4B]"
                    />
                    <span className="text-[11px] text-[#0F172A] font-medium">
                      Claim Clients from Intake Triage
                    </span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-[#E8E2D8] cursor-pointer hover:border-[#C59B4B]/60">
                    <input
                      type="checkbox"
                      checked={permissions.canModifyConsultationFees}
                      onChange={() => togglePermission('canModifyConsultationFees')}
                      className="rounded text-[#C59B4B] focus:ring-[#C59B4B]"
                    />
                    <span className="text-[11px] text-[#0F172A] font-medium">
                      Apply Client Fee Concessions
                    </span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-white border border-[#E8E2D8] cursor-pointer hover:border-[#C59B4B]/60">
                    <input
                      type="checkbox"
                      checked={permissions.requireAdminSummaryReview}
                      onChange={() => togglePermission('requireAdminSummaryReview')}
                      className="rounded text-amber-600 focus:ring-amber-500"
                    />
                    <span className="text-[11px] text-[#0F172A] font-medium">
                      Require Director Summary Sign-off
                    </span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Bio */}
          <div>
            <label htmlFor="addaffiliatemodal-field-5" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
              Clinical / Contemplative Bio &amp; Credentials
            </label>
            <textarea id="addaffiliatemodal-field-5"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Summary of contemplative background, JHora sidereal mastery, or hermetic cartomancy linchpins..."
              className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
            />
          </div>

          {/* Tracking, Commission & Capacity */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#E8E2D8]">
            <div>
              <label htmlFor="addaffiliatemodal-field-6" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                Affiliate Code *
              </label>
              <input id="addaffiliatemodal-field-6"
                type="text"
                required
                value={affiliateCode}
                onChange={(e) => setAffiliateCode(e.target.value.toUpperCase())}
                placeholder="ROSTOVA20"
                className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] font-mono font-bold focus:outline-none focus:border-[#C59B4B]"
              />
            </div>

            <div>
              <label htmlFor="addaffiliatemodal-commission-rate" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                Commission Rate (%)
              </label>
              <div className="flex items-center gap-1.5">
                <input id="addaffiliatemodal-commission-rate"
                  type="number"
                  min="5"
                  max="90"
                  value={commissionRatePercent}
                  onChange={(e) => setCommissionRatePercent(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] font-mono focus:outline-none focus:border-[#C59B4B]"
                />
                <span className="text-[#64748B] font-mono font-bold">%</span>
              </div>
            </div>

            <div>
              <label htmlFor="addaffiliatemodal-field-7" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                Weekly Capacity
              </label>
              <input id="addaffiliatemodal-field-7"
                type="text"
                value={workCapacity}
                onChange={(e) => setWorkCapacity(e.target.value)}
                placeholder="8 sessions / week"
                className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
              />
            </div>
          </div>

          {/* Banking / Payout Rail */}
          <div className="pt-2 border-t border-[#E8E2D8]">
            <h4 className="font-semibold text-[#0F172A] text-xs mb-2 flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-[#C59B4B]" />
              <span>Preferred Payout Method &amp; Banking Details</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="addaffiliatemodal-field-8" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                  Disbursement Method
                </label>
                <select id="addaffiliatemodal-field-8"
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value as PayoutMethod)}
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                >
                  <option value="wise">Wise (TransferWise - Recommended for Multi-currency)</option>
                  <option value="bank_wire">Direct Bank Wire / ACH / SEPA</option>
                  <option value="stripe">Stripe Connect Instant</option>
                  <option value="paypal">PayPal Mass Payouts</option>
                  <option value="crypto">USDC / Crypto Escrow (Base/ETH)</option>
                  <option value="check">Official Practice Check</option>
                </select>
              </div>

              <div>
                <label htmlFor="addaffiliatemodal-field-9" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                  Payout Reference (Optional)
                </label>
                <input id="addaffiliatemodal-field-9"
                  type="text"
                  value={payoutDetails}
                  onChange={(e) => setPayoutDetails(e.target.value)}
                  placeholder="Record only an approved reference"
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] font-mono text-xs focus:outline-none focus:border-[#C59B4B]"
                />
              </div>
            </div>
          </div>

          <div className="p-3 bg-[#FAF8F5] rounded-xl border border-[#E8E2D8] text-[11px] text-[#78716C] flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              This saves a practitioner profile to the authorized administration record. Firebase sign-in and any payout arrangements require separate approval and setup; no transfer or meeting room is created here.
            </span>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#E8E2D8] text-xs font-semibold text-[#64748B] hover:text-[#0F172A] hover:bg-[#FAF8F5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-bold hover:bg-[#C59B4B] hover:text-[#0F172A] transition-colors flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? 'Saving profile…' : 'Save practitioner profile'}</span>
            </button>
          </div>
        </form>
      </div>
    </AdminModalDialog>
  );
};
