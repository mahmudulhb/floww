import { describe, expect, it } from 'vitest';
import { parseAmountInput, parseQuantityInput, toMinor, fromMinor } from '@/lib/calculations/money';
import { formatCurrencyCompact } from '@/lib/formatters/currency';

/**
 * Separator handling for user-entered amounts. The rules must be deterministic:
 * a comma followed by 1–2 digits is a DECIMAL ("19,90" → 19.90), a comma
 * followed by exactly 3 digits is a THOUSANDS group ("1,250" → 1250) — and
 * genuinely ambiguous or malformed text is rejected (null) instead of being
 * silently scaled by 10–100×.
 */

describe('parseAmountInput — separators', () => {
  it('treats a comma followed by 1–2 digits as a decimal separator', () => {
    expect(parseAmountInput('19,90')).toBe(1990);
    expect(parseAmountInput('19,9')).toBe(1990);
    expect(parseAmountInput('0,5')).toBe(50);
  });

  it('treats a comma followed by 3 digits as a thousands separator', () => {
    expect(parseAmountInput('1,250')).toBe(125000);
    expect(parseAmountInput('12,34,567')).toBe(123456700);
    expect(parseAmountInput('1,250.50')).toBe(125050);
  });

  it('accepts the European format: periods group, comma decimals', () => {
    expect(parseAmountInput('1.250,50')).toBe(125050);
    expect(parseAmountInput('12.345,99')).toBe(1234599);
  });

  it('accepts plain values with up to two decimals', () => {
    expect(parseAmountInput('1250')).toBe(125000);
    expect(parseAmountInput('1250.50')).toBe(125050);
    expect(parseAmountInput('1250.5')).toBe(125050);
    expect(parseAmountInput(' 1,250 ')).toBe(125000);
  });

  it('rejects malformed text instead of guessing a value', () => {
    expect(parseAmountInput('')).toBeNull();
    expect(parseAmountInput('1.2.3')).toBeNull();
    expect(parseAmountInput('19,90,')).toBeNull();
    expect(parseAmountInput('1,25.50')).toBeNull();
    expect(parseAmountInput('abc')).toBeNull();
    // Three decimals is not money — and must not be read as thousands either.
    expect(parseAmountInput('1.250')).toBeNull();
  });

  it('round-trips through toMinor/fromMinor without drift', () => {
    for (const text of ['19,90', '1,250', '1250.50', '0,05']) {
      const minor = parseAmountInput(text)!;
      expect(toMinor(fromMinor(minor))).toBe(minor);
    }
  });
});

describe('parseQuantityInput — separators', () => {
  it('allows up to three decimals with either separator', () => {
    expect(parseQuantityInput('2,5')).toBe(2.5);
    expect(parseQuantityInput('0.125')).toBe(0.125);
    expect(parseQuantityInput('2.505')).toBe(2.505);
  });

  it('reads comma+3 digits as thousands', () => {
    expect(parseQuantityInput('1,250')).toBe(1250);
    expect(parseQuantityInput('12,34,567')).toBe(1234567);
  });

  it('rejects malformed text', () => {
    expect(parseQuantityInput('')).toBeNull();
    expect(parseQuantityInput('1.2.3')).toBeNull();
    expect(parseQuantityInput('a2')).toBeNull();
  });
});

describe('formatCurrencyCompact — k tier keeps one decimal', () => {
  it('does not round ৳1,500 up to ৳2k', () => {
    expect(formatCurrencyCompact(150000, 'BDT')).toBe('৳1.50k');
    expect(formatCurrencyCompact(2500000, 'BDT')).toBe('৳25.00k');
  });

  it('still compacts lakh and crore values correctly', () => {
    expect(formatCurrencyCompact(11102000, 'BDT')).toBe('৳1.10L');
    expect(formatCurrencyCompact(2500000000, 'BDT')).toBe('৳2.50Cr');
  });
});
