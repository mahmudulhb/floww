import { describe, expect, it } from 'vitest';
import { amountInWordsMinor } from '@/lib/calculations/amountWords';

/**
 * The "total in words" line printed on every invoice — South Asian scale for
 * BDT/INR, international scale for USD/EUR/GBP, minor units included.
 */

describe('amountInWordsMinor — BDT (South Asian scale)', () => {
  it('formats plain taka amounts', () => {
    expect(amountInWordsMinor(552_000, 'BDT')).toBe('Five thousand five hundred twenty taka only');
    expect(amountInWordsMinor(100, 'BDT')).toBe('One taka only');
  });

  it('appends poisha when minor units exist', () => {
    expect(amountInWordsMinor(552_050, 'BDT')).toBe('Five thousand five hundred twenty taka and fifty poisha only');
    expect(amountInWordsMinor(1_01, 'BDT')).toBe('One taka and one poisha only');
  });

  it('handles poisha-only amounts', () => {
    expect(amountInWordsMinor(50, 'BDT')).toBe('Fifty poisha only');
  });

  it('uses lakh and crore grouping', () => {
    expect(amountInWordsMinor(125_000_000, 'BDT')).toBe('Twelve lakh fifty thousand taka only');
    expect(amountInWordsMinor(1_050_000_000, 'BDT')).toBe('One crore five lakh taka only');
  });

  it('handles zero and rounds non-integers defensively', () => {
    expect(amountInWordsMinor(0, 'BDT')).toBe('Zero taka only');
    expect(amountInWordsMinor(Number.NaN, 'BDT')).toBe('Zero taka only');
  });
});

describe('amountInWordsMinor — international currencies', () => {
  it('formats USD with dollar/cent plurals', () => {
    expect(amountInWordsMinor(125_00, 'USD')).toBe('One hundred twenty-five dollars only');
    expect(amountInWordsMinor(100, 'USD')).toBe('One dollar only');
    expect(amountInWordsMinor(100_01, 'USD')).toBe('One hundred dollars and one cent only');
  });

  it('uses million/billion for western scales', () => {
    expect(amountInWordsMinor(1_500_000_00, 'USD')).toBe('One million five hundred thousand dollars only');
  });

  it('formats GBP with pence', () => {
    expect(amountInWordsMinor(5_02, 'GBP')).toBe('Five pounds and two pence only');
    expect(amountInWordsMinor(1_01, 'GBP')).toBe('One pound and one penny only');
  });

  it('formats EUR and INR', () => {
    expect(amountInWordsMinor(99_99, 'EUR')).toBe('Ninety-nine euros and ninety-nine cents only');
    expect(amountInWordsMinor(1_25_000_00, 'INR')).toBe('One lakh twenty-five thousand rupees only');
  });
});
