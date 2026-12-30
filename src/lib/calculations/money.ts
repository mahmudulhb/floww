/**
 * Decimal-safe money helpers.
 *
 * All persisted money values are integer minor units (poisha for BDT, cents for USD…).
 * No floating-point arithmetic is ever persisted; rounding happens only at explicit
 * calculation boundaries with Math.round on minor units.
 */

/** Convert a major-unit float (e.g. 1250.5) into integer minor units (125050). */
export function toMinor(major: number): number {
  return Math.round(major * 100);
}

/** Convert integer minor units into a major-unit float (for form inputs). */
export function fromMinor(minor: number): number {
  return minor / 100;
}

export function sumMinor(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

/** Round a percent of a minor amount to whole minor units (banker-safe: half-up). */
export function percentOfMinor(amount: number, percent: number): number {
  return Math.round((amount * percent) / 100);
}

/**
 * Parse user-entered numeric text with unambiguous separator rules.
 *
 * A comma followed by 1–2 digits (and no other separator) is a DECIMAL
 * ("19,90" → 19.90, "2,5" → 2.5). A comma followed by exactly 3 digits is a
 * THOUSANDS group ("1,250" → 1250) — including for quantities, so "1,250 pcs"
 * can never become 1.25 pcs. Values needing a third decimal must use a period
 * ("0.125"). The full European format ("1.250,50") is accepted too. Anything
 * else returns null so the caller can reject it instead of silently scaling
 * the value by 10–100×.
 */
function numericTextPatterns(plainDecimals: number): ReadonlyArray<{ re: RegExp; convert: (s: string) => number }> {
  const d = String(plainDecimals);
  return [
    // "19,90" — comma as decimal separator
    { re: /^\d+,\d{1,2}$/, convert: (s) => Number(s.replace(',', '.')) },
    // "1.250,50" — European: periods group thousands, comma decimals (both required)
    { re: /^\d{1,3}(?:\.\d{3})+,\d{1,2}$/, convert: (s) => Number(s.replace(/\./g, '').replace(',', '.')) },
    // "1,250" / "1,250.50" — comma as (western) thousands separator
    { re: new RegExp(`^\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,${d}})?$`), convert: (s) => Number(s.replace(/,/g, '')) },
    // "12,34,567" — lakh/crore grouping
    { re: new RegExp(`^\\d{1,2}(?:,\\d{2})*,\\d{3}(?:\\.\\d{1,${d}})?$`), convert: (s) => Number(s.replace(/,/g, '')) },
    // plain "1250" / "1250.50"
    { re: new RegExp(`^\\d+(?:\\.\\d{1,${d}})?$`), convert: Number },
  ];
}

function parseNumericText(text: string, plainDecimals: number): number | null {
  const cleaned = text.trim().replace(/\s/g, '');
  if (!cleaned) return null;
  for (const { re, convert } of numericTextPatterns(plainDecimals)) {
    if (re.test(cleaned)) {
      const value = convert(cleaned);
      if (!Number.isFinite(value) || value < 0) return null;
      return value;
    }
  }
  return null;
}

/** Parse user-entered money text ("1,250", "1250.50", "19,90") into minor units. */
export function parseAmountInput(text: string): number | null {
  const value = parseNumericText(text, 2);
  return value === null ? null : Math.round(value * 100);
}

/**
 * Parse user-entered quantity text ("2,5" → 2.5, "1,250" → 1250, "0.125" → 0.125)
 * into a number. Returns null when the text is not a valid non-negative quantity.
 */
export function parseQuantityInput(text: string): number | null {
  return parseNumericText(text, 3);
}
