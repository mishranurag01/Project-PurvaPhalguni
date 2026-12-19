import type { ServicePlan } from '../types/practice';

/** Price-free public metadata for older catalog publications and offline presentation.
 * Only the published Firestore record can supply price, availability or booking rights.
 */
export type ServicePresentation = Pick<ServicePlan, 'id' | 'code' | 'name' | 'shortDesc' | 'fullDesc' | 'includes' | 'preparationInstructions'>;
const common = {
  shortDesc: 'Consultation service',
  fullDesc: 'Service details and scope are confirmed before booking.',
  includes: ['Private consultation'],
  preparationInstructions: 'Review service terms before booking.',
};
export const SERVICE_PRESENTATION: readonly ServicePresentation[] = [
  { ...common, id: 'service-c', code: 'C', name: 'Cartomancy' },
  { ...common, id: 'service-a', code: 'A', name: 'Astrology' },
  { ...common, id: 'service-m', code: 'M', name: 'Ayurveda' },
  { ...common, id: 'service-ma', code: 'MA', name: 'Medicine + Astrology' },
  { ...common, id: 'service-mca', code: 'MCa', name: 'Medicine + Cartomancy' },
  { ...common, id: 'service-mac', code: 'MAC', name: 'Complete Experience' },
];
