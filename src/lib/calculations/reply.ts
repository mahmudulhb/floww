import type { ComplaintCategory, ComplaintPriority, CurrencyCode } from '@/types';
import { formatCurrency } from '@/lib/formatters/currency';
import { addDaysISO, daysFromToday, formatDate } from '@/lib/date';

/**
 * Template-based reply drafter.
 *
 * Produces an editable starting point from the complaint's message, category, priority,
 * customer name and (optionally) a resolution the user typed. It never promises anything
 * the business has not committed to, and the result is always a DRAFT the user edits,
 * copies and sends themselves — Floww never sends messages.
 */

export type ReplyTone = 'friendly' | 'professional' | 'apologetic';

export const REPLY_TONE_LABELS: Record<ReplyTone, string> = {
  friendly: 'Friendly',
  professional: 'Professional',
  apologetic: 'Apologetic',
};

interface ToneParts {
  greeting: (name: string) => string;
  opening: string;
  closing: string;
}

const TONES: Record<ReplyTone, ToneParts> = {
  friendly: {
    greeting: (name) => `Hi ${name},`,
    opening: 'Thanks so much for reaching out, and sorry for the trouble.',
    closing: 'We appreciate your patience — please reply here and we will sort it out together.',
  },
  professional: {
    greeting: (name) => `Dear ${name},`,
    opening: 'Thank you for bringing this to our attention.',
    closing: 'We will keep you updated until this is fully resolved. Thank you for your patience.',
  },
  apologetic: {
    greeting: (name) => `Dear ${name},`,
    opening: 'We are truly sorry for the experience you have had — this is not the standard we hold ourselves to.',
    closing: 'Once again, we sincerely apologise for the inconvenience, and we will follow up with you until it is put right.',
  },
};

const CATEGORY_BODY: Record<ComplaintCategory, (ctx: Ctx) => string> = {
  // When a resolution is given it is stated ONCE, in the dedicated "As agreed,
  // here is what we will do" line below — never spliced into the category
  // sentence as a second, uncapitalized copy.
  delivery: (ctx) =>
    `We understand your order has not arrived as expected${ctx.hasTimeReference ? ' and that the delay has gone on longer than promised' : ''}. We are checking the delivery status of your order right now.${ctx.resolution ? '' : ' Could you please share your order number or the phone number used at checkout so we can trace it quickly?'}`,
  product_quality: (ctx) =>
    `We are sorry to hear the item did not meet your expectations. This is not the quality we aim to deliver.${ctx.resolution ? '' : ' Please share a photo of the item and your order number so we can review it and offer a replacement or refund as appropriate.'}`,
  payment_refund: (ctx) =>
    `We understand you have a concern about a payment${ctx.hasPaymentReference ? '' : ' or refund'}. We take payment matters seriously and will review your transaction records carefully.${ctx.resolution ? '' : ' Please share your payment reference (transaction ID or receipt) so we can verify and process any amount due to you.'}`,
  service: (ctx) =>
    `We are sorry you did not get the quick, respectful response you deserved. We are reviewing how your request was handled with our team.${ctx.resolution ? '' : ' Please let us know any detail we missed so we can address it directly.'}`,
  other: (ctx) =>
    `Thank you for sharing this with us — we take every piece of feedback seriously, whether it is praise or a problem.${ctx.resolution ? '' : ' Could you tell us a little more about what happened so we can understand the full picture?'}`,
};

interface Ctx {
  resolution?: string;
  hasTimeReference: boolean;
  hasPaymentReference: boolean;
}

export interface DraftReplyInput {
  tone: ReplyTone;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  customerName: string | null;
  message: string;
  /** Optional action the user entered; inserted as a concrete commitment. */
  resolution?: string | null;
  businessName?: string;
}

function detectTimeReference(message: string): boolean {
  const t = message.toLowerCase();
  return /\b(days?|week|month)s?\s*(ago|now|still)|still (not|hasn|have not|waiting)/.test(t) || t.includes('three days');
}

function detectPaymentReference(message: string): boolean {
  const t = message.toLowerCase();
  return /\b(trx|transaction|receipt|bkash|nagad|rocket|order no|order number|invoice)\b/.test(t);
}

export function draftReply(input: DraftReplyInput): string {
  const tone = TONES[input.tone];
  const name = input.customerName?.trim() || 'there';
  const resolution = input.resolution?.trim();
  const ctx: Ctx = {
    resolution: resolution || undefined,
    hasTimeReference: detectTimeReference(input.message),
    hasPaymentReference: detectPaymentReference(input.message),
  };

  const lines: string[] = [tone.greeting(name), '', tone.opening];
  lines.push(CATEGORY_BODY[input.category](ctx));

  if (input.priority === 'urgent') {
    lines.push('We are treating this as an urgent case and it is now at the front of our queue.');
  }

  if (resolution) {
    lines.push(`As agreed, here is what we will do: ${resolution.charAt(0).toLowerCase()}${resolution.slice(1)}`);
  }

  lines.push('', tone.closing);
  lines.push('', `— ${input.businessName?.trim() || 'The team'}`);

  return lines.join('\n');
}

export interface QuoteDetails {
  businessName: string;
  productName: string;
  /** Suggested unit price in minor units — the only figure the customer sees. */
  unitPriceMinor: number;
  currencyCode: CurrencyCode;
  /** Optional planned order size; renders a total line when given. */
  volumeUnits?: number | null;
  /** Days the quote stays valid; the validity line is omitted when null. */
  validDays?: number | null;
  /** yyyy-MM-dd the quote is written on. */
  issueDateISO: string;
}

/**
 * Ready-to-send price quote text for a customer, copy-and-paste like complaint replies.
 * Internal figures — unit cost, fixed costs, margin, break-even — are deliberately
 * NEVER included; only the price the customer should see.
 */
export function buildQuoteText(d: QuoteDetails): string {
  const business = d.businessName.trim() || 'Our team';
  const product = d.productName.trim() || 'Product / service';

  const lines: string[] = [`QUOTATION — ${product}`];
  lines.push(`From ${business}`, '');
  lines.push(`Unit price: ${formatCurrency(d.unitPriceMinor, d.currencyCode)}`);

  if (d.volumeUnits !== null && d.volumeUnits !== undefined && d.volumeUnits > 0) {
    lines.push(`For ${d.volumeUnits} units: ${formatCurrency(d.volumeUnits * d.unitPriceMinor, d.currencyCode)} total`);
  }

  if (d.validDays !== null && d.validDays !== undefined && d.validDays > 0) {
    lines.push(`Valid for ${d.validDays} days (until ${formatDate(addDaysISO(d.issueDateISO, d.validDays))})`);
  }

  lines.push('', 'To confirm, reply here and we will prepare your invoice.');
  lines.push('', `— ${business}`);

  return lines.join('\n');
}

export interface PaymentReminderDetails {
  businessName: string;
  customerName: string | null;
  invoiceNumber: string;
  /** Outstanding balance in minor units. */
  amountDueMinor: number;
  currencyCode: CurrencyCode;
  dueDateISO: string;
  /** yyyy-MM-dd the reminder is written on. */
  todayISO: string;
}

/**
 * Ready-to-send payment reminder for a customer with an open balance.
 * Tone stays polite and factual — it states the invoice, the amount and the due
 * date, and (only when actually past due) mentions how late it is. Nothing is
 * sent automatically; the user copies the text into Messenger/SMS/WhatsApp.
 */
export function buildPaymentReminderText(d: PaymentReminderDetails): string {
  const business = d.businessName.trim() || 'Our team';
  const name = d.customerName?.trim() || 'there';
  const dueDate = formatDate(d.dueDateISO);
  const daysLate = -daysFromToday(d.dueDateISO, d.todayISO);

  const lines: string[] = [`Hi ${name},`, ''];
  lines.push(
    `A quick reminder about invoice ${d.invoiceNumber} — ${formatCurrency(d.amountDueMinor, d.currencyCode)} is still due.`,
  );
  if (daysLate > 0) {
    lines.push(
      `It was due on ${dueDate} and is now ${daysLate} ${daysLate === 1 ? 'day' : 'days'} overdue. If the payment has already been sent, please share the receipt so we can update our records — thank you!`,
    );
  } else {
    lines.push(`The due date is ${dueDate}. Could you confirm when we should expect the payment?`);
  }
  lines.push('', 'Reply here any time and we will send the payment details or answer questions.');
  lines.push('', `— ${business}`);

  return lines.join('\n');
}
