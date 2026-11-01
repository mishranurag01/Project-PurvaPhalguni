import {
  PUBLIC_PRICE_FIELDS,
  PUBLIC_REVIEW_FIELDS,
  PUBLIC_SERVICE_FIELDS,
  PUBLIC_SETTINGS_FIELDS,
} from "../shared/adminPublicFields";
import { validAdminResource } from "../shared/adminResources";

function select(
  value: unknown,
  fields: readonly string[],
): Record<string, any> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Malformed public record.");
  return Object.fromEntries(
    fields
      .filter((field) => Object.hasOwn(value, field))
      .map((field) => [field, (value as any)[field]]),
  );
}
export function publicAdminProjection(
  key: "settings" | "services" | "reviews",
  value: any,
) {
  let projected: any;
  if (key === "settings") projected = select(value, PUBLIC_SETTINGS_FIELDS);
  else if (key === "services")
    projected = value.map((row: any) => ({
      ...select(row, PUBLIC_SERVICE_FIELDS),
      ...(row.visionPricing == null
        ? {}
        : {
            visionPricing: {
              showOriginal: false,
              showDiscounted: false,
              buttonLabel: row.isActive ? "Explore service" : "Coming soon",
              ...select(row.visionPricing, PUBLIC_PRICE_FIELDS),
            },
          }),
    }));
  else
    projected = value
      .filter(
        (row: any) => row.isApproved === true && row.hasMedicalClaims === false,
      )
      .map((row: any) => select(row, PUBLIC_REVIEW_FIELDS));
  if (!validAdminResource(key, projected))
    throw new Error("Malformed public projection.");
  return projected;
}
