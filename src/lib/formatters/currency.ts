import type { CurrencyCode } from '@/types';

/**
 * Central currency formatting.
 *
 * Money is stored in integer minor units (poisha for BDT). For BDT we render the
 * ৳ symbol with western thousands grouping (matching `en-BD` number formatting),
 * which is clearer for on-screen scanning than the raw "BDT 1,234.56" ISO output.
 * Other currencies fall back to the standard Intl currency formatter.
 */
const SYMBOLS: Record<CurrencyCode, string> = {
  BDT: '৳',
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
};

function numberFormatter(currency: CurrencyCode): Intl.NumberFormat {
  if (currency === 'BDT') {
    return new Intl.NumberFormat('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return new Intl.NumberFormat('en-BD', { style: 'currency', currency });
}

export function formatCurrency(minor: number, currency: CurrencyCode = 'BDT'): string {
  const major = minor / 100;
  const negative = major < 0;
  try {
    if (currency === 'BDT') {
      const formatted = numberFormatter('BDT').format(Math.abs(major));
      return `${negative ? '-' : ''}${SYMBOLS.BDT}${formatted}`;
    }
    return numberFormatter(currency).format(major);
  } catch {
    return `${negative ? '-' : ''}${SYMBOLS[currency]}${Math.abs(major).toFixed(2)}`;
  }
}

export function formatCurrencyCompact(minor: number, currency: CurrencyCode = 'BDT'): string {
  const major = minor / 100;
  const abs = Math.abs(major);
  const sign = major < 0 ? '-' : '';
  const symbol = SYMBOLS[currency];
  const fmt = (value: number): string => {
    try {
      return numberFormatter('BDT').format(value);
    } catch {
      return String(value);
    }
  };
  try {
    // Lakh/crore grouping only makes sense for BDT; other currencies use k / M.
    if (currency === 'BDT') {
      if (abs >= 10_000_000) return `${sign}${symbol}${fmt(Math.round(abs / 1_000_000) / 10)}Cr`;
      if (abs >= 100_000) return `${sign}${symbol}${fmt(Math.round(abs / 10_000) / 10)}L`;
    } else if (abs >= 1_000_000) {
      return `${sign}${symbol}${fmt(Math.round(abs / 100_000) / 10)}M`;
    }
    if (abs >= 1_000) return `${sign}${symbol}${fmt(Math.round(abs / 100) / 10)}k`;
    return formatCurrency(minor, currency);
  } catch {
    return formatCurrency(minor, currency);
  }
}

export function currencySymbol(currency: CurrencyCode = 'BDT'): string {
  return SYMBOLS[currency];
}
