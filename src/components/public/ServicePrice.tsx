import type { ServicePlan } from "../../types/practice";
import { formatVisionINR, visionPriceDisplay } from "../../utils/visionPricing";

/** Display-only: Studio/Firestore owns amounts and flags; checkout remains server-authoritative. */
export function ServicePrice({ service }: { service: ServicePlan }) {
  const config = service.visionPricing;
  const amount = service.price;
  const reference = config
    ? [
        config.showOriginal && config.original > amount ? config.original : null,
        config.showDiscounted && config.discounted > amount ? config.discounted : null,
      ].filter((price): price is number => price !== null)
    : [];
  const unique = [...new Set(reference)];
  const discount = config ? visionPriceDisplay(config) : null;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      {unique.map((price) => (
        <s key={price} className="text-xs font-normal text-[#776f64]">
          {formatVisionINR(price)}
        </s>
      ))}
      <span className="font-semibold tabular-nums">{formatVisionINR(amount)}</span>
      {discount?.percentOff != null && unique.length > 0 && (
        <span className="text-xs font-semibold text-emerald-700">{discount.percentOff}% OFF</span>
      )}
    </span>
  );
}
