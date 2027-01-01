/**
 * CSV writer for spreadsheet programs: UTF-8 with BOM (Excel detects the encoding), CRLF line ends.
 * French and Arabic exports use ";" and a decimal comma, as Excel expects with those regional settings.
 */
export type Cell = string | number | null | undefined | { amount: number } | { rate: number | null };

export interface CsvFormat {
  separator: ';' | ',';
  decimal: ',' | '.';
}

export const csvFormat = (locale: string): CsvFormat => (locale === 'en' ? { separator: ',', decimal: '.' } : { separator: ';', decimal: ',' });

function amount(centimes: number, decimal: string): string {
  const sign = centimes < 0 ? '-' : '';
  const abs = Math.abs(centimes);
  return `${sign}${Math.floor(abs / 100)}${decimal}${String(abs % 100).padStart(2, '0')}`;
}

/** Text starting with = + - @ (or a tab/CR) would be run as a formula by spreadsheets: neutralise it. */
function safeText(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

export function formatCell(cell: Cell, f: CsvFormat): string {
  let out: string;
  if (cell === null || cell === undefined) out = '';
  else if (typeof cell === 'number') out = Number.isInteger(cell) ? String(cell) : String(cell).replace('.', f.decimal);
  else if (typeof cell === 'object' && 'amount' in cell) out = amount(cell.amount, f.decimal);
  else if (typeof cell === 'object' && 'rate' in cell) out = cell.rate === null ? '' : (Math.round(cell.rate * 1000) / 10).toFixed(1).replace('.', f.decimal);
  else out = safeText(String(cell));
  return /["\r\n]/.test(out) || out.includes(f.separator) ? `"${out.replace(/"/g, '""')}"` : out;
}

export function toCsv(header: string[], rows: Cell[][], f: CsvFormat): string {
  const lines = [header, ...rows].map((r) => r.map((c) => formatCell(c, f)).join(f.separator));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
