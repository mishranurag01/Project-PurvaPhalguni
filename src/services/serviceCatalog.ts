import type { ServicePlan } from '../types/practice';

/** Price-free public metadata for older catalog publications and offline presentation.
 * Only the published Firestore record can supply price, availability or booking rights.
 */
export type ServicePresentation = Pick<ServicePlan, 'id' | 'code' | 'name' | 'shortDesc' | 'fullDesc' | 'duration' | 'durationMinutes' | 'includes' | 'preparationInstructions'>;
const common = {
  shortDesc: 'Consultation service',
  fullDesc: 'Service details and scope are confirmed before booking.',
  includes: ['Private consultation'],
  preparationInstructions: 'Review service terms before booking.',
};
export const SERVICE_PRESENTATION: readonly ServicePresentation[] = [
  { ...common, id: 'service-c', code: 'C', name: 'Cartomancy', duration: '30 min', durationMinutes: 30 },
  { ...common, id: 'service-a', code: 'A', name: 'Astrology', duration: '40 min', durationMinutes: 40 },
  { ...common, id: 'service-m', code: 'M', name: 'Ayurveda', duration: '30 min', durationMinutes: 30 },
  { ...common, id: 'service-ma', code: 'MA', name: 'Medicine + Astrology', duration: '70 min', durationMinutes: 70 },
  { ...common, id: 'service-mca', code: 'MCa', name: 'Medicine + Cartomancy', duration: '60 min', durationMinutes: 60 },
  { ...common, id: 'service-mac', code: 'MAC', name: 'Complete Experience', duration: '100 min', durationMinutes: 100 },
];
