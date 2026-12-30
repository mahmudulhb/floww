import type { CurrencyCode } from '@/types';

/**
 * Amount in words for printed invoices — the "In words: … taka only" line
 * South Asian invoices traditionally carry next to the total.
 *
 * Money arrives as integer minor units (what the whole app stores). BDT and INR
 * use the South Asian scale (crore / lakh), western currencies use the
 * international scale (billion / million). Pure functions, unit tested.
 */

interface CurrencyWords {
  major: [singular: string, plural: string];
  minor: [singular: string, plural: string];
  /** true → crore/lakh scale, false → billion/million scale. */
  southAsian: boolean;
}

const CURRENCY_WORDS: Record<CurrencyCode, CurrencyWords> = {
  BDT: { major: ['taka', 'taka'], minor: ['poisha', 'poisha'], southAsian: true },
  INR: { major: ['rupee', 'rupees'], minor: ['paise', 'paise'], southAsian: true },
  USD: { major: ['dollar', 'dollars'], minor: ['cent', 'cents'], southAsian: false },
  EUR: { major: ['euro', 'euros'], minor: ['cent', 'cents'], southAsian: false },
  GBP: { major: ['pound', 'pounds'], minor: ['penny', 'pence'], southAsian: false },
};

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
] as const;

const TENS = [
  '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
] as const;

/** 0–99 in words; empty string for 0 (callers skip zero components). */
function twoDigitWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const tens = Math.floor(n / 10);
  const rest = n % 10;
  return rest === 0 ? TENS[tens] : `${TENS[tens]}-${ONES[rest]}`;
}

/** 0–999 in words; empty string for 0. */
function threeDigitWords(n: number): string {
  if (n === 0) return '';
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds > 0) parts.push(`${ONES[hundreds]} hundred`);
  const restWords = twoDigitWords(rest);
  if (restWords) parts.push(restWords);
  return parts.join(' ');
}

/** Split a non-negative integer into (scale-multiple, remainder, scaleWord) from the top. */
const SCALES = {
  southAsian: [
    { value: 10_000_000, word: 'crore' },
    { value: 100_000, word: 'lakh' },
    { value: 1_000, word: 'thousand' },
  ],
  western: [
    { value: 1_000_000_000, word: 'billion' },
    { value: 1_000_000, word: 'million' },
    { value: 1_000, word: 'thousand' },
  ],
} as const;

/** Any non-negative integer under 10^11 in words, using the chosen scale. */
function integerWords(n: number, southAsian: boolean): string {
  if (n === 0) return 'zero';
  const scales = southAsian ? SCALES.southAsian : SCALES.western;
  const parts: string[] = [];
  let remaining = n;
  for (const { value, word } of scales) {
    const count = Math.floor(remaining / value);
    if (count > 0) {
      parts.push(`${integerWords(count, southAsian)} ${word}`);
      remaining %= value;
    }
  }
  const hundreds = threeDigitWords(remaining);
  if (hundreds) parts.push(hundreds);
  return parts.join(' ');
}

function pluralize(pair: readonly [string, string], n: number): string {
  return n === 1 ? pair[0] : pair[1];
}

/**
 * Format an amount in integer minor units as a sentence, e.g.
 * `amountInWordsMinor(552000, 'BDT')` → "Five thousand five hundred twenty taka only".
 * Minor units are appended when present ("… and fifty poisha only").
 */
export function amountInWordsMinor(minor: number, currency: CurrencyCode): string {
  const words = CURRENCY_WORDS[currency];
  const safe = Number.isFinite(minor) ? Math.abs(Math.round(minor)) : 0;
  const majorUnits = Math.floor(safe / 100);
  const minorUnits = safe % 100;

  const segments: string[] = [];
  if (majorUnits > 0) {
    segments.push(`${integerWords(majorUnits, words.southAsian)} ${pluralize(words.major, majorUnits)}`);
  }
  if (minorUnits > 0) {
    segments.push(`${integerWords(minorUnits, words.southAsian)} ${pluralize(words.minor, minorUnits)}`);
  }
  if (segments.length === 0) {
    segments.push(`zero ${words.major[1]}`);
  }

  const sentence = `${segments.join(' and ')} only`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
