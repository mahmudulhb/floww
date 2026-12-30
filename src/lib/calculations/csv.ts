/**
 * CSV export helpers — pure string building, unit tested.
 *
 * Produces RFC-4180-style CSV: fields containing commas, double quotes or
 * line breaks are wrapped in double quotes and embedded quotes are doubled.
 * Rows use CRLF line endings so Excel opens them cleanly. The `downloadCSV`
 * helper (in lib/download.ts) prepends a UTF-8 BOM for the same reason.
 */

export type CsvCell = string | number | null | undefined;
export type CsvRow = Record<string, CsvCell>;

/** Format one cell: null/undefined become empty strings, numbers become plain digits. */
export function formatCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function csvLine(cells: readonly string[]): string {
  return cells
    .map((c) => (/[",\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c))
    .join(',');
}

/**
 * Build a CSV string from row objects. Column order comes from `headers`
 * when given, otherwise from the first row's keys. `headers` may name any
 * subset/reordering of row keys.
 */
export function toCSV(rows: readonly CsvRow[], headers?: readonly string[]): string {
  if (rows.length === 0 && (!headers || headers.length === 0)) return '';
  const cols = headers ?? Object.keys(rows[0] ?? {});
  const head = csvLine(cols.map((c) => String(c)));
  const body = rows.map((row) => csvLine(cols.map((c) => formatCsvCell(row[c]))));
  return [head, ...body].join('\r\n');
}
