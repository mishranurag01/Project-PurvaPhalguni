import { PUBLIC_SETTINGS_FIELDS, PUBLIC_SERVICE_FIELDS, PUBLIC_PRICE_FIELDS } from './adminPublicFields';
/** Resources formerly held only in PracticeStore. Bookings/payments stay on their dedicated APIs. */
export const ADMIN_RESOURCES = [
  "settings",
  "users",
  "services",
  "reviews",
  "knowledge_notes",
  "documents",
  "research_study",
  "research_participants",
  "audit_logs",
  "bulletins",
  "payouts",
] as const;
export type AdminResource = (typeof ADMIN_RESOURCES)[number];
export type ResourceRecord = { value: any; version: string };
export type AdminState = Record<AdminResource, ResourceRecord>;
export function isAdminResource(key: string): key is AdminResource {
  return ADMIN_RESOURCES.includes(key as AdminResource);
}
/** Bounded JSON only; credentials and prototype password digests never cross this boundary. */
export function validAdminResource(
  key: AdminResource,
  value: unknown,
): boolean {
  const json = JSON.stringify(value);
  if (
    !json ||
    json.length > 500_000 ||
    /"(?:password|passwordHash|passwordSalt|passwordAlgorithm|__proto__|constructor|prototype)"\s*:/.test(
      json,
    )
  )
    return false;
  const safe = (item: any, depth = 0): boolean =>
    depth < 12 &&
    (item === null ||
      typeof item === "boolean" ||
      (typeof item === "string" && item.length <= 30000) ||
      (typeof item === "number" && Number.isFinite(item)) ||
      (Array.isArray(item) &&
        item.length <= 1000 &&
        item.every((v) => safe(v, depth + 1))) ||
      (typeof item === "object" &&
        item !== null &&
        Object.keys(item).length <= 80 &&
        Object.values(item).every((v) => safe(v, depth + 1))));
  if (!safe(value)) return false;
  if (key === "settings") {
    const fields: readonly string[] = PUBLIC_SETTINGS_FIELDS;
    return (
      !!value &&
      !Array.isArray(value) &&
      typeof value === "object" &&
      Object.keys(value).every((k) => fields.includes(k)) &&
      fields.every((k) => typeof (value as any)[k] === "string") &&
      (value as any).contactEmail.length <= 256 &&
      (value as any).contactPhone.length <= 40 &&
      (value as any).officeLocation.length <= 300
    );
  }
  if (key === "research_study") {
    const study = value as any;
    return (
      !!study &&
      !Array.isArray(study) &&
      ["id", "protocolNumber", "title", "hypothesis", "leadResearcher"].every(
        (k) => typeof study[k] === "string",
      ) &&
      ["Active", "Peer Review", "Draft"].includes(study.status) &&
      Array.isArray(study.limitations) &&
      study.limitations.every((v: unknown) => typeof v === "string") &&
      Number.isInteger(study.variableCount) &&
      study.variableCount >= 0 &&
      Number.isInteger(study.sampleSize) &&
      study.sampleSize >= 0
    );
  }
  if (
    !Array.isArray(value) ||
    !value.every(
      (v) => v && typeof v === "object" && typeof v.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(v.id),
    )
  )
    return false;
  if (new Set(value.map((v) => v.id)).size !== value.length) return false;
  if (key === "users")
    return value.every(
      (v) =>
        ["admin", "client", "affiliate"].includes(v.role) &&
        typeof v.name === "string" &&
        typeof v.email === "string" &&
        typeof v.consentGiven === "boolean" &&
        (v.activeStatus === undefined ||
          ["active", "pending", "suspended", "deactivated"].includes(
            v.activeStatus,
          )) &&
        (v.commissionRate === undefined ||
          (typeof v.commissionRate === "number" &&
            v.commissionRate >= 0 &&
            v.commissionRate <= 1)),
    );
  const strings = (row: any, fields: string[]) =>
    fields.every((field) => typeof row[field] === "string");
  const stringList = (list: any) =>
    Array.isArray(list) && list.every((v) => typeof v === "string");
  if (key === "reviews")
    return value.every(
      (v) =>
        strings(v, ["clientName", "serviceUsed", "date", "quote"]) &&
        Number.isFinite(v.rating) &&
        v.rating >= 1 &&
        v.rating <= 5 &&
        Number.isFinite(v.order) &&
        typeof v.isApproved === "boolean" &&
        typeof v.hasMedicalClaims === "boolean" &&
        (!v.isApproved || !v.hasMedicalClaims),
    );
  if (key === "knowledge_notes")
    return value.every(
      (v) =>
        strings(v, [
          "title",
          "category",
          "excerpt",
          "content",
          "author",
          "updatedAt",
        ]) &&
        stringList(v.tags) &&
        ["admin_only", "affiliate_accessible"].includes(v.accessLevel),
    );
  if (key === "documents")
    return value.every(
      (v) =>
        strings(v, ["name", "category", "size", "uploadedAt", "description"]) &&
        ["PDF", "Guide", "Template", "Protocol"].includes(v.format) &&
        ["admin_only", "affiliate_accessible"].includes(v.accessLevel),
    );
  if (key === "research_participants")
    return value.every(
      (v) =>
        strings(v, [
          "deidentifiedId",
          "intakeDate",
          "verifiedOutcomeCategory",
          "outcomeDate",
          "outcomeSource",
          "researchNotes",
          "associatedHypothesisId",
        ]) &&
        stringList(v.primaryAstrologicalSignatures) &&
        typeof v.consentActive === "boolean" &&
        typeof v.withdrawn === "boolean" &&
        (!v.withdrawn || !v.consentActive),
    );
  if (key === "bulletins")
    return value.every(
      (v) =>
        strings(v, [
          "title",
          "content",
          "targetAffiliateId",
          "authorName",
          "createdAt",
        ]) &&
        ["urgent", "protocol", "scheduling", "payout", "general"].includes(
          v.priority,
        ) &&
        stringList(v.acknowledgedBy),
    );
  if (key === "payouts")
    return value.every(
      (v) =>
        strings(v, [
          "affiliateId",
          "affiliateName",
          "currency",
          "method",
          "methodDetails",
          "referenceId",
          "createdAt",
          "processedBy",
        ]) &&
        ["completed", "processing"].includes(v.status) &&
        typeof v.amount === "number" &&
        v.amount > 0 &&
        typeof v.referenceId === "string" &&
        !!v.referenceId.trim(),
    );
  if (key === "services")
    return (
      value.length === 6 &&
      value.every(
        (v) =>
          Object.keys(v).every(key => (PUBLIC_SERVICE_FIELDS as readonly string[]).includes(key)) &&
          (v.isPopular === undefined || typeof v.isPopular === 'boolean') &&
          strings(v, [
            "code",
            "name",
            "shortDesc",
            "fullDesc",
            "preparationInstructions",
          ]) &&
          stringList(v.includes) &&
          Number.isFinite(v.price) &&
          v.price >= 0 &&
          v.currency === "INR" &&
          typeof v.isActive === "boolean" &&
          (v.visionPricing == null ||
            (typeof v.visionPricing === "object" &&
              !Array.isArray(v.visionPricing) &&
              Object.keys(v.visionPricing).every(k => (PUBLIC_PRICE_FIELDS as readonly string[]).includes(k)) &&
              ["original", "discounted", "festive"].every(
                (t) =>
                  Number.isFinite(v.visionPricing[t]) &&
                  v.visionPricing[t] >= 0,
              ) &&
              ["showOriginal", "showDiscounted"].every(
                (k) => typeof v.visionPricing[k] === "boolean",
              ) &&
              typeof v.visionPricing.buttonLabel === "string" &&
              v.visionPricing.buttonLabel.length <= 60 &&
              (v.visionPricing.activeTier === undefined ||
                (["original", "discounted", "festive"].includes(v.visionPricing.activeTier) ||
                  (typeof v.visionPricing.activeTier === "string" && v.visionPricing.activeTier.startsWith("custom:") &&
                    Array.isArray(v.visionPricing.customOffers) &&
                    v.visionPricing.customOffers.some((offer: any) => offer.id === v.visionPricing.activeTier.slice(7)))) ) &&
              (v.visionPricing.customOffers === undefined ||
                (Array.isArray(v.visionPricing.customOffers) && v.visionPricing.customOffers.length <= 20 &&
                  new Set(v.visionPricing.customOffers.map((offer: any) => offer?.id)).size === v.visionPricing.customOffers.length &&
                  v.visionPricing.customOffers.every((offer: any) => offer && typeof offer.id === "string" &&
                    /^[a-zA-Z0-9_-]{1,80}$/.test(offer.id) && typeof offer.name === "string" &&
                    offer.name.trim().length > 0 && offer.name.length <= 40 &&
                    Number.isSafeInteger(offer.price) && offer.price >= 0 && offer.price <= 10000000))))),
      )
    );
  return true;
}
