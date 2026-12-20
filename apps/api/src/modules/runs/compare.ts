/**
 * Compares two runs of the same dataset row by row.
 * A row is "better" when B passes a check A failed (and fails none A passed), "worse" the other way round,
 * "mixed" when both happen, "reworded" when the verdicts match but the answer changed, "same" otherwise.
 */
export type Verdict = 'better' | 'worse' | 'mixed' | 'reworded' | 'same' | 'missing';

type Score = { evaluatorId: string; status?: string; passed: boolean };
type Trace = { status: string; output: string | null; scores: Score[] } | null;

const done = (t: Trace) => new Map((t?.scores ?? []).filter((s) => (s.status ?? 'done') === 'done').map((s) => [s.evaluatorId, s.passed]));

export function verdict(a: Trace, b: Trace): { verdict: Verdict; flipped: string[] } {
  if (!a || !b) return { verdict: 'missing', flipped: [] };
  const errA = a.status === 'error';
  const errB = b.status === 'error';
  if (errA !== errB) return { verdict: errA ? 'better' : 'worse', flipped: [] };
  const sa = done(a);
  const sb = done(b);
  let up = 0;
  let down = 0;
  const flipped: string[] = [];
  for (const [id, pa] of sa) {
    if (!sb.has(id)) continue;
    const pb = sb.get(id)!;
    if (pa === pb) continue;
    flipped.push(id);
    if (pb) up++;
    else down++;
  }
  if (up && down) return { verdict: 'mixed', flipped };
  if (up) return { verdict: 'better', flipped };
  if (down) return { verdict: 'worse', flipped };
  const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
  return { verdict: norm(a.output) === norm(b.output) ? 'same' : 'reworded', flipped };
}
