import type { BookingSession } from '../../types/practice';
export function bookingFromRecord(id: string, data: Record<string, unknown>): BookingSession {
  if (!['pending_verification','confirmed','rescheduled','completed','cancelled'].includes(String(data.status)) ||
      typeof data.amount !== 'number' || !Number.isFinite(data.amount)) throw new Error('A booking record requires schema review.');
  const text = (key: string) => typeof data[key] === 'string' ? data[key] as string : '';
  const created = data.createdAt as {toDate?: () => Date} | string | undefined;
  const createdAt = typeof created === 'string' ? created : created?.toDate?.().toISOString() || '';
  return { ...data, id, createdAt, clientName:text('clientName'), clientEmail:text('clientEmail'),
    serviceName:text('serviceName'), date:text('date'), timeSlot:text('timeSlot'), affiliateName:text('affiliateName'),
  } as BookingSession;
}
