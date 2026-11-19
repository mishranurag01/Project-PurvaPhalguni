import { requestPrice, RequestError } from './bookingValidation';
import { servicePriceAcknowledgement } from '../shared/publicServiceCatalog';
import type { RequestInput } from '../domain/bookingValidation';
export class CatalogChangedError extends RequestError {
  constructor(){super(409,'Service pricing changed or has not been reviewed. Review the current service price and save again.');}
}
/** Reads only trusted server catalog data. Client acknowledgement never sets money. */
export function validateBookingQuote(input:RequestInput,records:unknown) {
  const quote=requestPrice(input.serviceId,records);
  const service=(records as any[]).find(service=>service.id===input.serviceId);
  if(input.priceAcknowledgement!==servicePriceAcknowledgement(service))throw new CatalogChangedError();
  return quote;
}
