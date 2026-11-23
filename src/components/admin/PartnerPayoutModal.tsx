import { AdminModalDialog } from "./BookingDetailsDialog";
import { auth } from '../../services/firebase';
import React, { useState, useEffect } from 'react';
import { UserProfile, PayoutMethod, PartnerPayout } from '../../types/practice';
import { PracticeStore } from '../../services/store';
import { soundSynth } from '../../utils/soundAmbience';
import {
  X,
  CreditCard,
  DollarSign,
  Building,
  CheckCircle2,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  Send,
  Wallet
} from 'lucide-react';

interface PartnerPayoutModalProps {
  isOpen: boolean;
  affiliates: UserProfile[];
  preselectedAffiliateId?: string;
  onClose: () => void;
  onPayoutProcessed: (payout: PartnerPayout) => void;
}

export const PartnerPayoutModal: React.FC<PartnerPayoutModalProps> = ({
  isOpen,
  affiliates,
  preselectedAffiliateId,
  onClose,
  onPayoutProcessed
}) => {
  const [selectedAffiliateId, setSelectedAffiliateId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [method, setMethod] = useState<PayoutMethod>('wise');
  const [methodDetails, setMethodDetails] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  // Fetch pending balances
  const workloadSummary = PracticeStore.getAffiliateWorkloadSummary();

  useEffect(() => {
    if (preselectedAffiliateId) {
      setSelectedAffiliateId(preselectedAffiliateId);
    } else if (affiliates.length > 0 && !selectedAffiliateId) {
      setSelectedAffiliateId(affiliates[0].id);
    }
  }, [preselectedAffiliateId, affiliates]);

  // When selected affiliate changes, autofill details & pending balance
  useEffect(() => {
    if (!selectedAffiliateId) return;
    const partner = affiliates.find((a) => a.id === selectedAffiliateId);
    if (partner) {
      const metric = workloadSummary.affiliateMetrics.find(
        (m) => m.affiliate.id === selectedAffiliateId
      );
      if (metric && metric.pendingPayout > 0) {
        setAmount(metric.pendingPayout.toString());
      } else setAmount('');

      setMethod(partner.payoutMethodPreference || 'wise');
      setMethodDetails(partner.payoutAccountDetails || '');
      setReferenceId('');

      setNotes(`Honoraria disbursement for completed consultations and reading folios.`);
    }
  }, [selectedAffiliateId]);

  if (!isOpen) return null;

  const currentPartner = affiliates.find((a) => a.id === selectedAffiliateId);
  const currentMetric = workloadSummary.affiliateMetrics.find(
    (m) => m.affiliate.id === selectedAffiliateId
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (saving) return;
    if (!PracticeStore.hasAdministrationConnection) {
      setErrorMsg('Connect to the authorized administration service before recording a payout.');
      return;
    }

    if (!currentPartner) {
      setErrorMsg('Please select a partner practitioner.');
      return;
    }

    const numericAmount = parseFloat(amount);
    if (!numericAmount || numericAmount <= 0) {
      setErrorMsg('Please enter a valid disbursement amount greater than ₹0.');
      return;
    }

    if (!referenceId.trim()) {
      setErrorMsg('Please enter a transaction reference or transfer ID.');
      return;
    }
    if (!methodDetails.trim()) {
      setErrorMsg('Enter the actual recipient details for this external transfer.');
      return;
    }

    if (!window.confirm(`Record ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(numericAmount)} as a payout ledger entry for ${currentPartner.name}? This records the external transfer details but does not transfer funds.`)) return;

    setSaving(true);
    try {
    const newPayout = PracticeStore.sendPayout({
      affiliateId: currentPartner.id,
      affiliateName: currentPartner.name,
      affiliateEmail: currentPartner.email,
      amount: numericAmount,
      currency: 'INR',
      method,
      methodDetails: methodDetails.trim(),
      referenceId: referenceId.trim(),
      notes: notes.trim(),
      processedBy: auth.currentUser?.uid || 'Administrator'
    });
    await PracticeStore.waitForAdministration();
    if (PracticeStore.hasPendingAdministration) throw new Error('Save is pending.');
    soundSynth.playCelestialChime();
    onPayoutProcessed(newPayout);
    onClose();
    } catch {
      setErrorMsg('Payout ledger entry was not confirmed saved. Review the administration status before retrying.');
    } finally { setSaving(false); }
  };

  return (
    <AdminModalDialog label="Record practitioner payout" centered onClose={onClose}>
      <div className="bg-white rounded-3xl border border-[#E8E2D8] max-w-xl w-full p-6 sm:p-8 shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <button type="button" aria-label="Close record practitioner payout"
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-full text-[#64748B] hover:text-[#0F172A] hover:bg-[#FAF8F5] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-2 pr-12">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-serif font-bold text-[#0F172A]">
              Record Practitioner Payout
            </h3>
            <p className="text-xs text-[#64748B]">
              Record external payment details for the practitioner ledger. This form does not transfer funds.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div role="alert" className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4 text-xs">
          {/* Partner Selector */}
          <div>
            <label htmlFor="partnerpayoutmodal-field-1" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
              Select Partner Practitioner *
            </label>
            <select id="partnerpayoutmodal-field-1"
              value={selectedAffiliateId}
              onChange={(e) => setSelectedAffiliateId(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] font-medium text-xs focus:outline-none focus:border-[#C59B4B]"
            >
              {affiliates.map((aff) => {
                const metric = workloadSummary.affiliateMetrics.find(
                  (m) => m.affiliate.id === aff.id
                );
                return (
                  <option key={aff.id} value={aff.id}>
                    {aff.name} ({aff.specialty}) — Pending Due: ₹{metric?.pendingPayout || 0}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Pending Balance Snapshot */}
          {currentMetric && (
            <div className="p-3 bg-[#FAF8F5] rounded-xl border border-[#E8E2D8] flex items-center justify-between text-xs">
              <div>
                <span className="text-[#64748B]">Current Unpaid Liability:</span>
                <span className="ml-1.5 font-mono font-bold text-[#0F172A] text-sm">
                  ₹{currentMetric.pendingPayout.toLocaleString("en-IN")}
                </span>
              </div>
              <div className="text-[11px] text-[#78716C]">
                Total Earned: ₹{currentMetric.earnedCommission} · Disbursed: ₹{currentMetric.paidOut}
              </div>
            </div>
          )}

          {/* Amount & Method */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="partnerpayoutmodal-field-2" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                Disbursement Amount (INR) *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 font-bold text-[#64748B]" aria-hidden="true">₹</span>
                <input id="partnerpayoutmodal-field-2"
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] font-mono font-bold text-sm focus:outline-none focus:border-[#C59B4B]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="partnerpayoutmodal-field-3" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
                Payout Method / Rail *
              </label>
              <select id="partnerpayoutmodal-field-3"
                value={method}
                onChange={(e) => setMethod(e.target.value as PayoutMethod)}
                className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
              >
                <option value="wise">Wise (TransferWise - Fast International)</option>
                <option value="bank_wire">Direct Wire / ACH / SEPA Bank Transfer</option>
                <option value="stripe">Stripe Connect Instant Payout</option>
                <option value="paypal">PayPal Mass Payouts / Business</option>
                <option value="crypto">Digital payout (not configured)</option>
                <option value="check">Certified Practice Check</option>
              </select>
            </div>
          </div>

          {/* Account / Routing / IBAN Details */}
          <div>
            <label htmlFor="partnerpayoutmodal-field-4" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
              Recipient Account / IBAN / Email Details *
            </label>
            <input id="partnerpayoutmodal-field-4"
              type="text"
              required
              value={methodDetails}
              onChange={(e) => setMethodDetails(e.target.value)}
              placeholder="e.g. IBAN CH93 0024... or wise-email@domain.com"
              className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] font-mono text-xs focus:outline-none focus:border-[#C59B4B]"
            />
          </div>

          {/* Reference ID */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="partnerpayoutmodal-reference" className="block font-semibold uppercase tracking-wider text-[#0F172A] text-[10px]">
                Transaction Reference / Batch ID *
              </label>
            </div>
            <input
              id="partnerpayoutmodal-reference"
              type="text"
              required
              value={referenceId}
              onChange={(e) => setReferenceId(e.target.value)}
              placeholder="WISE-2026-9812"
              className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] font-mono text-xs focus:outline-none focus:border-[#C59B4B]"
            />
          </div>

          {/* Notes */}
          <div>
            <label htmlFor="partnerpayoutmodal-field-5" className="block font-semibold uppercase tracking-wider text-[#0F172A] mb-1 text-[10px]">
              Disbursement Notes &amp; Covered Sessions
            </label>
            <textarea id="partnerpayoutmodal-field-5"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Honoraria settlement for September 2026 completed consultations."
              className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
            />
          </div>

          <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200 text-[11px] text-emerald-800 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Recording a receipt updates {currentPartner?.name}'s internal ledger and activity record. It does not transfer funds or independently verify a payment.
            </span>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E8E2D8]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#E8E2D8] text-xs font-semibold text-[#64748B] hover:text-[#0F172A] hover:bg-[#FAF8F5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !PracticeStore.hasAdministrationConnection}
              className="px-5 py-2 rounded-xl bg-emerald-800 text-white text-xs font-bold hover:bg-emerald-900 transition-colors flex items-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>{saving ? 'Recording…' : `Record ₹${amount || '—'} payout`}</span>
            </button>
          </div>
        </form>
      </div>
    </AdminModalDialog>
  );
};
