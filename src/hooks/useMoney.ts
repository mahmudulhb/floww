import { useCallback } from 'react';
import type { CurrencyCode } from '@/types';
import { formatCurrency, formatCurrencyCompact, currencySymbol } from '@/lib/formatters/currency';
import { useWorkspace } from './useData';

/**
 * The workspace currency and formatters bound to it. Every money figure in the UI
 * goes through `fmt` / `fmtCompact` so changing the currency in Settings changes the
 * whole app, not just the Overview page.
 */
export function useMoney() {
  const workspace = useWorkspace();
  const currency: CurrencyCode = workspace.data?.currency ?? 'BDT';
  const fmt = useCallback((minor: number) => formatCurrency(minor, currency), [currency]);
  const fmtCompact = useCallback((minor: number) => formatCurrencyCompact(minor, currency), [currency]);
  return { currency, symbol: currencySymbol(currency), fmt, fmtCompact };
}
