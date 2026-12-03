/** Development and emulator defaults. Production Node processes load only empty state.
 * Release browser builds additionally alias this module to releaseStoreDefaults.
 */
import * as empty from './releaseStoreDefaults';
const defaults = typeof process !== 'undefined' && process.env.NODE_ENV === 'production'
  ? empty
  : await import('./demoData').then(data => ({
      INITIAL_SETTINGS: data.DEMO_SETTINGS,
      INITIAL_USERS: data.DEMO_USERS,
      INITIAL_SERVICES: data.DEMO_SERVICES,
      INITIAL_BOOKINGS: data.DEMO_BOOKINGS,
      INITIAL_SUMMARIES: data.DEMO_SUMMARIES,
      INITIAL_NOTES: data.DEMO_NOTES,
      INITIAL_MESSAGES: data.DEMO_MESSAGES,
      INITIAL_REVIEWS: data.DEMO_REVIEWS,
      INITIAL_KNOWLEDGE_NOTES: data.DEMO_KNOWLEDGE_NOTES,
      INITIAL_DOCUMENTS: data.DEMO_DOCUMENTS,
      INITIAL_RESEARCH_STUDY: data.DEMO_RESEARCH_STUDY,
      INITIAL_RESEARCH_PARTICIPANTS: data.DEMO_RESEARCH_PARTICIPANTS,
      INITIAL_AUDIT_LOGS: data.DEMO_AUDIT_LOGS,
      INITIAL_BULLETINS: data.DEMO_BULLETINS,
      INITIAL_PAYOUTS: data.DEMO_PAYOUTS,
    }));

export const INITIAL_SETTINGS = defaults.INITIAL_SETTINGS;
export const INITIAL_USERS = defaults.INITIAL_USERS;
export const INITIAL_SERVICES = defaults.INITIAL_SERVICES;
export const INITIAL_BOOKINGS = defaults.INITIAL_BOOKINGS;
export const INITIAL_SUMMARIES = defaults.INITIAL_SUMMARIES;
export const INITIAL_NOTES = defaults.INITIAL_NOTES;
export const INITIAL_MESSAGES = defaults.INITIAL_MESSAGES;
export const INITIAL_REVIEWS = defaults.INITIAL_REVIEWS;
export const INITIAL_KNOWLEDGE_NOTES = defaults.INITIAL_KNOWLEDGE_NOTES;
export const INITIAL_DOCUMENTS = defaults.INITIAL_DOCUMENTS;
export const INITIAL_RESEARCH_STUDY = defaults.INITIAL_RESEARCH_STUDY;
export const INITIAL_RESEARCH_PARTICIPANTS = defaults.INITIAL_RESEARCH_PARTICIPANTS;
export const INITIAL_AUDIT_LOGS = defaults.INITIAL_AUDIT_LOGS;
export const INITIAL_BULLETINS = defaults.INITIAL_BULLETINS;
export const INITIAL_PAYOUTS = defaults.INITIAL_PAYOUTS;
