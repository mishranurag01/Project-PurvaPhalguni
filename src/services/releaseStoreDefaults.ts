/** Empty release state. Firebase and trusted server reads hydrate real records. */
import type { WebsiteSettings, ResearchStudy, UserProfile, ServicePlan, BookingSession,
  ReadingSummary, PractitionerNote, DirectMessage, ReviewItem, KnowledgeNote,
  KnowledgeDocument, ResearchParticipant, AuditLogEntry, AdminBulletin, PartnerPayout } from '../types/practice';

export const INITIAL_SETTINGS: WebsiteSettings = {
  brandName: 'PURVAPHALGUNI',
  tagline: 'Medical Astrology & Cartomancy',
  requiredDisclaimer: 'Services are offered for spiritual and educational purposes only. They are not medical advice, diagnosis, treatment, or a substitute for care from a qualified healthcare professional.',
  contactEmail: '', contactPhone: '', officeLocation: '', aboutStory: '', aboutPhilosophy: '',
  aboutApproach: '', privacyPolicyText: '', termsText: '', consentPolicyText: '',
};
export const INITIAL_USERS: UserProfile[] = [];
export const INITIAL_SERVICES: ServicePlan[] = [];
export const INITIAL_BOOKINGS: BookingSession[] = [];
export const INITIAL_SUMMARIES: ReadingSummary[] = [];
export const INITIAL_NOTES: PractitionerNote[] = [];
export const INITIAL_MESSAGES: DirectMessage[] = [];
export const INITIAL_REVIEWS: ReviewItem[] = [];
export const INITIAL_KNOWLEDGE_NOTES: KnowledgeNote[] = [];
export const INITIAL_DOCUMENTS: KnowledgeDocument[] = [];
export const INITIAL_RESEARCH_STUDY: ResearchStudy = {
  id: 'research-study', protocolNumber: '', title: 'No research study configured',
  hypothesis: '', leadResearcher: '', status: 'Draft', limitations: [], variableCount: 0, sampleSize: 0,
};
export const INITIAL_RESEARCH_PARTICIPANTS: ResearchParticipant[] = [];
export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [];
export const INITIAL_BULLETINS: AdminBulletin[] = [];
export const INITIAL_PAYOUTS: PartnerPayout[] = [];
