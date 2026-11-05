/** Manual WhatsApp message preparation. Never sends a message or uses an unofficial API. */
export type StudioTemplateId = 'request_received' | 'appointment_confirmed' | 'appointment_reminder' | 'appointment_cancelled';
export type StudioTemplate = { id: StudioTemplateId; title: string; body: string };
export const DEFAULT_STUDIO_TEMPLATES: readonly StudioTemplate[] = [
  { id: 'request_received', title: 'Request received', body: 'Hello {{name}}, we have received your {{service}} consultation request. Reference: {{reference}}. We will contact you after reviewing availability.' },
  { id: 'appointment_confirmed', title: 'Appointment confirmed', body: 'Hello {{name}}, your {{service}} appointment is confirmed for {{date}} at {{time}}. Reference: {{reference}}.' },
  { id: 'appointment_reminder', title: 'Appointment reminder', body: 'Hello {{name}}, this is a reminder about your {{service}} appointment on {{date}} at {{time}}.' },
  { id: 'appointment_cancelled', title: 'Appointment cancelled', body: 'Hello {{name}}, your {{service}} appointment ({{reference}}) has been cancelled. Please contact us if you have questions.' },
];
export type TemplateVariables = { name: string; service: string; reference: string; date: string; time: string };
export function renderStudioTemplate(body: string, variables: TemplateVariables): string {
  return body.replace(/{{(name|service|reference|date|time)}}/g, (_match, key: keyof TemplateVariables) => variables[key] ?? '');
}
/** Indian and international E.164-style numbers. The recipient must have opted into contact. */
export function whatsappClickToChat(phone: string, message: string): string | null {
  const normalized = phone.trim().replace(/[\s().\-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) return null;
  const digits = normalized.slice(1);
  return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
}
