/** Calendar-only birth values must never be interpreted as UTC instants. */
export function calendarToday(now = Date.now(), timeZone = 'Asia/Kolkata'): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function calendarDateValid(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}
export const birthTimeValid = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export function birthTime24(hour: number, minute: number, period: 'AM' | 'PM'): string {
  if (!Number.isInteger(hour) || hour < 1 || hour > 12 || !Number.isInteger(minute) || minute < 0 || minute > 59) throw new Error('Invalid birth time.');
  return `${String(hour % 12 + (period === 'PM' ? 12 : 0)).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
export type BirthField = 'birthDate' | 'birthTime' | 'birthCity';
export interface BirthIssue { field: BirthField; message: string }
export function birthIssue(b: { date: string; time: string; city: string; latitude?: number; longitude?: number; selected?: boolean }, now = Date.now()): BirthIssue | null {
  const issue = (field: BirthField, message: string) => ({ field, message });
  if (!b.date) return issue('birthDate', 'Enter your date of birth.');
  if (!calendarDateValid(b.date)) return issue('birthDate', 'Enter a valid calendar date of birth.');
  if (b.date > calendarToday(now)) return issue('birthDate', 'Date of birth cannot be in the future.');
  if (!b.time) return issue('birthTime', 'Select your birth time.');
  if (!birthTimeValid(b.time)) return issue('birthTime', 'Select a valid birth time, including AM or PM.');
  if (!b.city.trim()) return issue('birthCity', 'Select your birth location from the suggestions.');
  if (b.city.length > 120) return issue('birthCity', 'Birth location must be 120 characters or fewer.');
  if (b.selected === false) return issue('birthCity', 'Choose a birth location again after editing it.');
  const hasLat = b.latitude !== undefined, hasLon = b.longitude !== undefined;
  if (!hasLat && !hasLon) return issue('birthCity', 'Choose a birth location with coordinates from the suggestions.');
  if (!hasLat || !hasLon) return issue('birthCity', 'Birth location coordinates are invalid. Choose the location again.');
  if (typeof b.latitude !== 'number' || !Number.isFinite(b.latitude) || Math.abs(b.latitude) > 90 || typeof b.longitude !== 'number' || !Number.isFinite(b.longitude) || Math.abs(b.longitude) > 180) return issue('birthCity', 'Birth location coordinates are invalid. Choose the location again.');
  return null;
}
