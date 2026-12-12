import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {
  loadLetterheadTemplate,
  loadLiberationSerif,
  receiptGold,
  receiptInk,
  receiptMoney
} from './receipt-pdf-renderer.mjs';

/**
 * One A4 document per booking. The same renderer produces the acknowledgement,
 * the verified payment receipt and the no-payment acknowledgement, so a booking
 * can never have two documents that disagree about its financial state.
 *
 * Every value here is a trusted server projection: the booking record plus the
 * independent verification stored by the payment Worker. Nothing is accepted
 * from the browser.
 */
export const BOOKING_DOCUMENT_KINDS = Object.freeze({
  PAID: 'paid',
  PENDING: 'pending',
  FREE: 'free'
});

const STATUS_BANDS = Object.freeze({
  payment_verified: { label: 'PAYMENT VERIFIED', accent: [0.09, 0.48, 0.25] },
  payment_pending: { label: 'PAYMENT PENDING', accent: [0.67, 0.43, 0.27] },
  payment_failed: { label: 'PAYMENT NOT COMPLETED', accent: [0.67, 0.43, 0.27] },
  payment_expired: { label: 'PAYMENT WINDOW CLOSED', accent: [0.67, 0.43, 0.27] },
  payment_refunded: { label: 'PAYMENT REFUNDED', accent: [0.67, 0.43, 0.27] },
  booking_cancelled: { label: 'BOOKING CANCELLED', accent: [0.67, 0.43, 0.27] },
  payment_under_review: { label: 'PAYMENT UNDER REVIEW', accent: [0.67, 0.43, 0.27] },
  no_payment_required: { label: 'NO PAYMENT REQUIRED', accent: [0.67, 0.43, 0.27] }
});
const KIND_DEFAULT_BAND = Object.freeze({
  paid: 'payment_verified',
  pending: 'payment_pending',
  free: 'no_payment_required'
});

const A4 = { width: 595.28, height: 841.89 };
const PAGE_LEFT = 62;
const FOOTER_TOP = 165;
const FOOTER_LIMIT = 178;

function clip(value, max) {
  const text = String(value ?? '')
    .replace(/[\r\n\t]+/gu, ' ')
    .replace(/[\u0000-\u001f\u007f]/gu, '')
    .trim();
  return text.length > max ? text.slice(0, max - 3) + '...' : text;
}

function isIsoDate(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function documentDate(value) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata'
  }).format(new Date(value));
}

function humanize(value) {
  return String(value || '')
    .replace(/_/gu, ' ')
    .replace(/^\w/u, c => c.toUpperCase());
}

const SERVICE_LABELS = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  email: 'Email',
  phone: 'Phone call',
  in_person: 'In person',
  online_text: 'Online text'
};

function serviceLabel(value) {
  return SERVICE_LABELS[value] || humanize(value);
}

export function bookingDocumentKind(payment) {
  if (!payment || typeof payment !== 'object') throw new Error('Payment view is required');
  if (!Number.isSafeInteger(payment.amountPaise) || payment.amountPaise < 0)
    throw new Error('Invalid booking amount');
  if (payment.amountPaise === 0) return BOOKING_DOCUMENT_KINDS.FREE;
  if (payment.status === 'verified' && payment.receiptReady === true)
    return BOOKING_DOCUMENT_KINDS.PAID;
  return BOOKING_DOCUMENT_KINDS.PENDING;
}

/**
 * Fail closed on any document that would misstate money. A receipt without a
 * verified paid state, or a paid document for a zero-amount booking, is refused
 * before a single page is drawn.
 */
export function bookingDocumentValidate(document) {
  if (!document || typeof document !== 'object') throw new Error('Document is required');
  const { kind, documentNumber, bookingReference, customer, service, amount, payment } = document;
  if (!Object.values(BOOKING_DOCUMENT_KINDS).includes(kind)) throw new Error('Unknown document kind');
  if (!/^[A-Za-z0-9-]{6,40}$/.test(String(documentNumber || '')))
    throw new Error('Invalid document identifier');
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(String(bookingReference || '')))
    throw new Error('Invalid booking reference');
  if (!customer || typeof customer.name !== 'string' || !customer.name.trim())
    throw new Error('Customer name is required');
  if (!service || typeof service.name !== 'string' || !service.name.trim())
    throw new Error('Service name is required');
  if (!amount || amount.currency !== 'INR' || !Number.isSafeInteger(amount.totalPaise) || amount.totalPaise < 0)
    throw new Error('Invalid amount');
  if (!Number.isSafeInteger(amount.discountPaise ?? 0) || (amount.discountPaise ?? 0) < 0)
    throw new Error('Invalid discount');
  if ((amount.discountPaise ?? 0) > 0) {
    if (!Number.isSafeInteger(amount.listPaise) || amount.listPaise !== amount.totalPaise + amount.discountPaise)
      throw new Error('Discount must reconcile with the payable amount');
  }
  if (!isIsoDate(document.issuedAt)) throw new Error('Invalid issue date');
  if (kind === BOOKING_DOCUMENT_KINDS.PAID) {
    if (amount.totalPaise === 0) throw new Error('A paid receipt requires a positive amount');
    if (!payment || !isIsoDate(payment.paidAt)) throw new Error('A paid receipt requires a verification date');
    if (!payment.orderReference) throw new Error('A paid receipt requires the gateway order reference');
    if (amount.paidPaise !== amount.totalPaise) throw new Error('Paid amount must equal the verified amount');
  }
  if (kind === BOOKING_DOCUMENT_KINDS.FREE) {
    if (amount.totalPaise !== 0) throw new Error('A no-payment document requires a zero amount');
    if (payment && (payment.paidAt || payment.orderReference || payment.providerReference))
      throw new Error('A no-payment document must not carry payment evidence');
  }
  if (kind === BOOKING_DOCUMENT_KINDS.PENDING) {
    if (payment && payment.paidAt) throw new Error('A pending document must not carry a payment date');
    if (amount.paidPaise !== 0) throw new Error('A pending document must not claim an amount paid');
  }
  const statusKey = document.statusKey ?? KIND_DEFAULT_BAND[kind];
  if (!Object.hasOwn(STATUS_BANDS, statusKey)) throw new Error('Unknown document status');
  if (kind === BOOKING_DOCUMENT_KINDS.PAID && statusKey !== 'payment_verified')
    throw new Error('A paid receipt must state verified payment');
  if (kind === BOOKING_DOCUMENT_KINDS.FREE && statusKey !== 'no_payment_required')
    throw new Error('A no-payment document must state that no payment was required');
  if (kind === BOOKING_DOCUMENT_KINDS.PENDING &&
      ['payment_verified', 'no_payment_required'].includes(statusKey))
    throw new Error('A pending document must not state a completed payment');
  return document;
}

export async function bookingDocumentRender(input) {
  bookingDocumentValidate(input);
  const document = input;
  const original = await loadLetterheadTemplate();
  const pdf = await PDFDocument.load(original);
  if (pdf.getPageCount() !== 1) throw new Error('Letterhead template must contain exactly one page');
  const letterhead = pdf.getPage(0);
  const size = letterhead.getSize();
  if (Math.abs(size.width - A4.width) > 15 || Math.abs(size.height - A4.height) > 15)
    throw new Error('Letterhead must be A4 portrait');
  pdf.registerFontkit(fontkit);
  const [regularBytes, boldBytes] = await Promise.all([
    loadLiberationSerif('Regular'),
    loadLiberationSerif('Bold')
  ]);
  const regular = await pdf.embedFont(regularBytes, { subset: true });
  const bold = await pdf.embedFont(boldBytes, { subset: true });

  const status = STATUS_BANDS[document.statusKey ?? KIND_DEFAULT_BAND[document.kind]];
  const statusColor = rgb(status.accent[0], status.accent[1], status.accent[2]);
  const statusTint = rgb(
    status.accent[0] * 0.14 + 0.86,
    status.accent[1] * 0.14 + 0.86,
    status.accent[2] * 0.14 + 0.86,
  );
  const x = PAGE_LEFT;
  const maxWidth = size.width - x;
  let page = letterhead;
  let y = size.height - 140;
  let pageNumber = 1;

  const continuationPage = () => {
    page = pdf.addPage([size.width, size.height]);
    page.drawText('PURVAPHALGUNI', { x, y: size.height - 58, size: 9.5, font: bold, color: receiptGold });
    page.drawText('Booking document continued', { x, y: size.height - 72, size: 8.5, font: regular, color: receiptInk });
    page.drawLine({
      start: { x, y: size.height - 82 }, end: { x: maxWidth, y: size.height - 82 },
      thickness: 0.7, color: receiptGold
    });
    y = size.height - 104;
    pageNumber += 1;
  };
  const ensure = needed => {
    if (y - needed < FOOTER_LIMIT) continuationPage();
  };
  const line = (label, value) => {
    ensure(19);
    page.drawText(clip(label, 34), { x, y, size: 9.3, font: bold, color: receiptInk });
    page.drawText(clip(value, 74), { x: x + 168, y, size: 9.3, font: regular, color: receiptInk });
    y -= 17.5;
  };
  const section = title => {
    ensure(40);
    y -= 6;
    page.drawText(title.toUpperCase(), { x, y, size: 10.5, font: bold, color: receiptGold });
    y -= 12;
    page.drawLine({ start: { x, y }, end: { x: maxWidth, y }, thickness: 0.7, color: receiptGold });
    y -= 16;
  };
  const paragraph = (text, options = {}) => {
    ensure(14);
    page.drawText(clip(text, options.max || 96), {
      x, y, size: options.size || 8.2, font: options.bold ? bold : regular, color: receiptInk
    });
    y -= 13;
  };

  page.drawText(
    document.kind === BOOKING_DOCUMENT_KINDS.PAID
      ? 'BOOKING ACKNOWLEDGEMENT & PAYMENT RECEIPT'
      : 'BOOKING ACKNOWLEDGEMENT',
    { x, y, size: 14.5, font: bold, color: receiptInk }
  );
  y -= 21;
  page.drawRectangle({ x, y: y - 3, width: 168, height: 15, color: statusTint });
  page.drawText(status.label, {
    x: x + 6, y: y + 1, size: 8.4, font: bold, color: statusColor
  });
  if (document.kind === BOOKING_DOCUMENT_KINDS.PAID)
    page.drawText('Payment independently verified by the payment provider', {
      x: x + 180, y: y + 1, size: 8.2, font: regular, color: receiptInk
    });
  y -= 22;

  section('Document');
  line('Document identifier', document.documentNumber);
  line('Booking reference', document.bookingReference);
  line('Issued', documentDate(document.issuedAt));

  section('Customer');
  line('Name', document.customer.name);
  if (document.customer.email) line('Email', document.customer.email);

  section('Consultation');
  line('Service', document.service.name);
  line('Consultation mode', serviceLabel(document.service.mode) || 'Not specified');
  if (document.service.channel) line('Communication channel', serviceLabel(document.service.channel));
  if (document.appointment?.date) line('Preferred date', document.appointment.date);
  if (document.appointment?.time) line('Preferred time', document.appointment.time);
  if (document.appointment?.timezone) line('Timezone', document.appointment.timezone);
  line('Booking status', humanize(document.appointment?.status) || 'Recorded');

  section('Payment');
  if (document.amount.discountPaise > 0)
    line('Service price', receiptMoney(document.amount.listPaise, document.amount.currency));
  line('Amount payable', receiptMoney(document.amount.totalPaise, document.amount.currency));
  if (document.amount.discountPaise > 0)
    line('Discount applied', receiptMoney(document.amount.discountPaise, document.amount.currency));
  if (document.kind === BOOKING_DOCUMENT_KINDS.PAID) {
    line('Amount paid', receiptMoney(document.amount.paidPaise, document.amount.currency));
    line('Payment date', documentDate(document.payment.paidAt));
    line('Payment method', document.payment.method || 'Payment gateway');
    line('Gateway order', document.payment.orderReference);
    if (document.payment.providerReference)
      line('Provider reference', document.payment.providerReference);
  } else if (document.kind === BOOKING_DOCUMENT_KINDS.FREE) {
    line('Payment status', 'Not required — no payment due');
  } else {
    line('Amount paid', receiptMoney(0, document.amount.currency));
    line('Payment status', humanize(document.payment?.status || 'pending'));
    if (document.payment?.orderReference) line('Gateway order', document.payment.orderReference);
  }
  if (document.payment?.message) paragraph(document.payment.message, { max: 96 });

  if (y < FOOTER_LIMIT) continuationPage();
  page.drawLine({ start: { x, y: FOOTER_TOP }, end: { x: maxWidth, y: FOOTER_TOP }, thickness: 0.6, color: receiptGold });
  page.drawText('DOCUMENT STATUS', { x, y: 151, size: 9, font: bold, color: receiptGold });
  const footnotes = document.kind === BOOKING_DOCUMENT_KINDS.PAID
    ? [
        'Payment verified by independent server-side verification; this is not a tax invoice.',
        'Not proof of consultation, diagnosis or service delivery.'
      ]
    : document.kind === BOOKING_DOCUMENT_KINDS.FREE
      ? [
          'No payment was required for this booking; no transaction reference exists.',
          'Appointment confirmation follows the practice review process.'
        ]
      : [
          'No payment is confirmed. This booking acknowledgement is not a payment receipt.',
          'Payment status is set only by independent server-side verification.'
        ];
  page.drawText(clip(footnotes[0], 108), { x, y: 137, size: 8.3, font: regular, color: receiptInk });
  page.drawText(clip(footnotes[1], 108), { x, y: 124, size: 7.5, font: regular, color: receiptInk });
  page.drawText('Page ' + pageNumber, { x: maxWidth - 34, y: 124, size: 7.2, font: regular, color: receiptInk });

  pdf.setTitle(
    (document.kind === BOOKING_DOCUMENT_KINDS.PAID
      ? 'Booking Acknowledgement & Payment Receipt - '
      : 'Booking Acknowledgement - ') + document.bookingReference
  );
  pdf.setSubject('PurvaPhalguni booking document');
  pdf.setCreator('PurvaPhalguni booking document renderer');
  pdf.setLanguage('en-IN');
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}
