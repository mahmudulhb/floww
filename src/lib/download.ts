import { toCSV, type CsvRow } from './calculations/csv';

/**
 * Client-side file download helper (browser only).
 * Prepends a UTF-8 BOM so Excel renders exported CSV text correctly.
 */
export function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob(['\uFEFF' + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Download rows as a CSV file, e.g. downloadCSV('floww-invoices-2026-12-27.csv', rows). */
export function downloadCSV(filename: string, rows: readonly CsvRow[], headers?: readonly string[]): void {
  downloadTextFile(filename, toCSV(rows, headers));
}
