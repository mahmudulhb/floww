import { describe, expect, it } from 'vitest';
import { formatCsvCell, toCSV } from '@/lib/calculations/csv';
import { buildQuoteText } from '@/lib/calculations/reply';

describe('toCSV builds RFC-4180-safe CSV', () => {
  it('joins rows with CRLF and uses the first row keys as headers', () => {
    const csv = toCSV([
      { name: 'Jute Runner', stock: 42 },
      { name: 'Bowl', stock: 7 },
    ]);
    expect(csv).toBe('name,stock\r\nJute Runner,42\r\nBowl,7');
  });

  it('quotes fields containing commas and doubles embedded quotes', () => {
    const csv = toCSV([{ note: 'Paid 1,500 "advance" only' }]);
    expect(csv).toBe('note\r\n"Paid 1,500 ""advance"" only"');
  });

  it('quotes fields containing line breaks', () => {
    const csv = toCSV([{ note: 'line one\nline two' }]);
    expect(csv).toBe('note\r\n"line one\nline two"');
  });

  it('renders null, undefined and numbers correctly', () => {
    expect(formatCsvCell(null)).toBe('');
    expect(formatCsvCell(undefined)).toBe('');
    expect(formatCsvCell(1500)).toBe('1500');
    expect(formatCsvCell(0)).toBe('0');
  });

  it('honours an explicit header subset and order', () => {
    const csv = toCSV([{ a: 1, b: 2, c: 3 }], ['c', 'a']);
    expect(csv).toBe('c,a\r\n3,1');
  });

  it('emits only the header line when there are no rows but headers exist', () => {
    expect(toCSV([], ['name', 'qty'])).toBe('name,qty');
    expect(toCSV([])).toBe('');
  });
});

describe('buildQuoteText drafts a customer-safe quote', () => {
  const base = {
    businessName: 'Nokshi Craft House',
    productName: 'Jute Table Runner',
    unitPriceMinor: 31429,
    currencyCode: 'BDT' as const,
    issueDateISO: '2026-12-27',
  };

  it('shows the unit price and business, never internal costs or margin', () => {
    const text = buildQuoteText(base);
    expect(text).toContain('QUOTATION — Jute Table Runner');
    expect(text).toContain('From Nokshi Craft House');
    expect(text).toContain('Unit price: ৳314.29');
    expect(text).not.toMatch(/cost|margin|break-even|fixed/i);
  });

  it('adds a total line for a planned volume (200 × ৳314.29 = ৳62,858)', () => {
    const text = buildQuoteText({ ...base, volumeUnits: 200 });
    expect(text).toContain('For 200 units: ৳62,858.00 total');
  });

  it('adds a validity line with the computed expiry date', () => {
    const text = buildQuoteText({ ...base, validDays: 15 });
    expect(text).toContain('Valid for 15 days (until 11 Jan 2027)');
  });

  it('omits volume and validity lines when not provided', () => {
    const text = buildQuoteText(base);
    expect(text).not.toContain('For ');
    expect(text).not.toContain('Valid for ');
    expect(text).toContain('To confirm, reply here and we will prepare your invoice.');
  });

  it('falls back to a default product name and business when blank', () => {
    const text = buildQuoteText({ ...base, businessName: '  ', productName: '' });
    expect(text).toContain('QUOTATION — Product / service');
    expect(text).toContain('— Our team');
  });
});
