/** Display helpers for times, numbers and percentages. */
export const ms = (v?: number | null) => (v == null ? '—' : v < 1000 ? `${Math.round(v)} ms` : `${(v / 1000).toFixed(v < 10000 ? 2 : 1)} s`);

export const num = (v?: number | null) => (v == null ? '—' : v.toLocaleString());

export const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

export function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

