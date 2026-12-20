/** Turns pasted CSV/TSV or a JSON array into dataset rows. */
export function parseRows(text: string): { input: string; expected: string; notes: string }[] {
  const t = text.trim();
  if (!t) return [];
  if (t.startsWith('[')) {
    try {
      const str = (v: unknown) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
      return JSON.parse(t).map((r: any) => ({ input: str(r.input ?? r.question), expected: str(r.expected ?? r.answer ?? r.output), notes: str(r.notes) })).filter((r: any) => r.input);
    } catch {
      return [];
    }
  }
  const lines = csv(t);
  const header = lines[0]?.map((h) => h.toLowerCase().trim()) ?? [];
  const hasHeader = header.includes('input');
  const col = (n: string, fallback: number) => (hasHeader ? header.indexOf(n) : fallback);
  return (hasHeader ? lines.slice(1) : lines)
    .map((l) => ({ input: l[col('input', 0)] ?? '', expected: l[col('expected', 1)] ?? '', notes: l[col('notes', 2)] ?? '' }))
    .filter((r) => r.input.trim());
}

function csv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"', i++);
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\t') (row.push(cell), (cell = ''));
    else if (c === '\n') (row.push(cell), rows.push(row), (row = []), (cell = ''));
    else if (c !== '\r') cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => r.some((x) => x.trim()));
}

