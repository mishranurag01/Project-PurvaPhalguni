import { INITIAL_SETTINGS } from '../src/services/releaseStoreDefaults';
import { SERVICE_PRESENTATION } from '../src/services/serviceCatalog';
import { INITIAL_SERVICE_AVAILABILITY, INITIAL_SERVICE_PRICES, servicePriceDisplay } from '../src/utils/servicePricing';
import { normalizeCatalogServices } from '../src/shared/publicServiceCatalog';
import { publicAdminProjection } from '../src/shared/publicProjection';

export const PRODUCTION_FIREBASE_PROJECT_ID = 'purvaphalguni-production';

/**
 * Build only first-run business configuration. No identities, customer records,
 * bookings, payment records, audit history, or demo content are included.
 */
export function buildProductionBootstrapDocuments(publishedAt: string) {
  if (!Number.isFinite(Date.parse(publishedAt))) {
    throw new Error('A valid publication timestamp is required.');
  }

  const settings = structuredClone(INITIAL_SETTINGS);
  const services = normalizeCatalogServices(SERVICE_PRESENTATION.map((service) => {
    const visionPricing = {
      ...INITIAL_SERVICE_PRICES[service.code as keyof typeof INITIAL_SERVICE_PRICES],
      activeTier: 'discounted' as const,
    };
    return {
      ...service,
      price: servicePriceDisplay(visionPricing).amount,
      currency: 'INR',
      isActive: INITIAL_SERVICE_AVAILABILITY[service.code as keyof typeof INITIAL_SERVICE_AVAILABILITY],
      isPopular: false,
      visionPricing,
    };
  }));

  const publicContact = {
    contactEmail: settings.contactEmail,
    contactPhone: settings.contactPhone,
    officeLocation: settings.officeLocation,
  };

  return [
    {
      path: 'administration/settings',
      data: { value: settings, updatedBy: 'production-bootstrap', updatedAt: publishedAt },
    },
    {
      path: 'administration/services',
      data: { value: services, updatedBy: 'production-bootstrap', updatedAt: publishedAt },
    },
    {
      path: 'publicCatalog/vision',
      data: { schemaVersion: 1, revision: 1, publishedAt, services },
    },
    {
      path: 'publicSettings/contact',
      data: publicContact,
    },
    {
      path: 'publicAdministration/settings',
      data: { schemaVersion: 1, value: publicAdminProjection('settings', settings) },
    },
    {
      path: 'publicAdministration/reviews',
      data: { schemaVersion: 1, value: [] },
    },
    {
      path: 'administrationSignals/current',
      data: {
        settings: 0,
        services: 0,
        reviews: 0,
        audit_logs: 0,
        profileFeedReady: true,
      },
    },
  ] as const;
}
