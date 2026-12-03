import type { ServicePlan } from "../../types/practice";
import { formatServiceINR, servicePriceDisplay } from "../../utils/servicePricing";

/** Promotional display only. Transactions retain their server-verified snapshots. */
export function ServicePrice({ service }: { service: ServicePlan }) {
  const display = service.visionPricing ? servicePriceDisplay(service.visionPricing) : null;
  const amount = display ? display.amount : service.price;
  const valid = Number.isSafeInteger(amount) && amount >= 0;
  const inconsistent = !!display && (display.amount !== service.price || display.issues.length > 0);
  return (
    <span className="service-price" data-price-state={!valid ? "invalid" : inconsistent ? "review" : display ? "configured" : "unconfigured"}>
      {valid ? <>
        {display?.references.map(reference => (
          <s key={reference.tier} className={`service-price-reference service-price-${reference.tier}`}>
            <span className="sr-only">{reference.tier === "original" ? "Original price: " : "Discounted reference price: "}</span>
            {formatServiceINR(reference.amount)}
          </s>
        ))}
        <strong className="service-price-payable"><span className="sr-only">Payable price: </span>{formatServiceINR(amount)}</strong>
        {display?.percentOff != null && <span className="service-price-discount">{display.percentOff}% OFF</span>}
      </> : <span>Price unavailable</span>}
      {inconsistent && <span className="service-price-notice">Pricing requires review</span>}
    </span>
  );
}
