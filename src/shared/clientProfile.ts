export const PROFILE_LIMITS = { name: 100, phone: 30, birthDate: 10, birthTime: 5, birthCity: 120, primaryIntention: 1000 } as const;
export type ClientProfileFields = Record<keyof typeof PROFILE_LIMITS, string>;
export function normalizeClientProfile(value: unknown): ClientProfileFields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid profile.');
  const data = value as Record<string, unknown>;
  if (Object.keys(data).some(key => !Object.hasOwn(PROFILE_LIMITS, key))) throw new Error('Unsupported profile field.');
  const result = {} as ClientProfileFields;
  for (const [key, max] of Object.entries(PROFILE_LIMITS)) {
    if (typeof data[key] !== 'string' || (data[key] as string).length > max) throw new Error('Invalid profile field.');
    result[key as keyof ClientProfileFields] = (data[key] as string).trim();
  }
  if (!result.name || (result.birthDate && (!/^\d{4}-\d{2}-\d{2}$/.test(result.birthDate) || !Number.isFinite(Date.parse(result.birthDate)) || new Date(result.birthDate).toISOString().slice(0,10) !== result.birthDate || Date.parse(result.birthDate) > Date.now())) ||
      (result.birthTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(result.birthTime))) throw new Error('Invalid profile details.');
  return result;
}
