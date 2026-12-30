/**
 * Central date helpers.
 *
 * Business dates (issue/due, follow-ups) are handled as `yyyy-MM-dd` strings in the
 * user's LOCAL timezone — never via UTC shifts — so overdue/due-today logic matches
 * what the shop owner sees on their calendar. Timestamps (created_at etc.) are ISO.
 */

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Today's local date as `yyyy-MM-dd`. */
export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A Date object shifted to local date parts → `yyyy-MM-dd`. */
export function toLocalDateISO(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Parse `yyyy-MM-dd` into a local Date (midnight). Safe for ±0 comparisons. */
export function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** Add days to a `yyyy-MM-dd` string, in local time. */
export function addDaysISO(iso: string, days: number): string {
  const d = parseLocalDate(iso);
  d.setDate(d.getDate() + days);
  return toLocalDateISO(d);
}

/** Whole-day difference: `iso - today` in days (negative = past). */
export function daysFromToday(iso: string, today: string = todayISO()): number {
  const msPerDay = 86_400_000;
  const a = parseLocalDate(iso).getTime();
  const b = parseLocalDate(today).getTime();
  return Math.round((a - b) / msPerDay);
}

/** `12 Mar 2026` */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = parseLocalDate(iso.slice(0, 10));
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Calendar date of an ISO timestamp in the user's LOCAL timezone. Never use
 * `iso.slice(0, 10)` for this: that is the UTC date, which is a day off for
 * anything recorded near midnight (e.g. before 6 AM in UTC+6 Bangladesh).
 * Returns '' for unparseable input.
 */
export function localDateOfTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : toLocalDateISO(d);
}

/** `12 Mar 2026, 4:05 PM` */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  const min = pad(d.getMinutes());
  return `${formatDate(toLocalDateISO(d))}, ${h}:${min} ${ampm}`;
}

/** `12 Mar` — compact label for charts/tables. */
export function formatDateShort(iso: string): string {
  const d = parseLocalDate(iso.slice(0, 10));
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

/** `Mar 2026` — month bucket label. */
export function formatMonthLabel(year: number, monthIndex: number): string {
  return `${MONTHS_SHORT[monthIndex]} ${year}`;
}

export function isValidDateISO(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = parseLocalDate(iso);
  return !Number.isNaN(d.getTime()) && toLocalDateISO(d) === iso;
}

/** Month keys of the last N months, oldest first, as `yyyy-MM`. */
export function lastNMonthKeys(n: number, today: string = todayISO()): Array<{ key: string; year: number; monthIndex: number }> {
  const d = parseLocalDate(today);
  const out: Array<{ key: string; year: number; monthIndex: number }> = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const dt = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({
      key: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`,
      year: dt.getFullYear(),
      monthIndex: dt.getMonth(),
    });
  }
  return out;
}

/** First day of month for a `yyyy-MM` key as `yyyy-MM-dd`. */
export function monthKeyStart(key: string): string {
  return `${key}-01`;
}
