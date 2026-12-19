/** Explicit publication contracts. Private administrative properties cannot become public by spread. */
export const PUBLIC_SETTINGS_FIELDS = [
  "brandName",
  "tagline",
  "requiredDisclaimer",
  "contactEmail",
  "contactPhone",
  "officeLocation",
  "aboutStory",
  "aboutPhilosophy",
  "aboutApproach",
  "privacyPolicyText",
  "termsText",
  "consentPolicyText",
] as const;
export const PUBLIC_SERVICE_FIELDS = [
  "id",
  "code",
  "name",
  "shortDesc",
  "fullDesc",
  "price",
  "currency",
  "includes",
  "preparationInstructions",
  "isActive",
  "isPopular",
  "visionPricing",
] as const;
export const PUBLIC_PRICE_FIELDS = [
  "original",
  "discounted",
  "festive",
  "showOriginal",
  "showDiscounted",
  "buttonLabel",
  "activeTier",
] as const;
export const PUBLIC_REVIEW_FIELDS = [
  "id",
  "clientName",
  "rating",
  "quote",
  "serviceUsed",
  "order",
  "date",
  "isApproved",
  "hasMedicalClaims",
] as const;
