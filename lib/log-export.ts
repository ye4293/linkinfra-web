import type { LogStat } from './types/log';

export function csvCell(value: unknown) {
  if (value == null) return '';
  if (typeof value === 'number') return String(value);
  const raw = String(value);
  const text = /^\s*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export async function collectLogs(
  read: (page: number) => Promise<{ list: LogStat[]; total: number }>,
  size: number
) {
  const first = await read(1);
  const rows = [...first.list];
  const pages = Math.ceil(first.total / size);
  const batchSize = 4;
  for (let page = 2; page <= pages; page += batchSize) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(batchSize, pages - page + 1) }, (_, i) =>
        read(page + i)
      )
    );
    for (const { list } of batch) rows.push(...list);
  }
  if (
    rows.length !== first.total ||
    new Set(rows.map((row) => row.id)).size !== rows.length
  )
    throw new Error('Log results changed');
  return rows;
}
