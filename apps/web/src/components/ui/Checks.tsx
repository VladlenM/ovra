export function Checks({ scores }: { scores: { passed: boolean }[] }) {
  if (!scores?.length) return <span className="faint">—</span>;
  const ok = scores.filter((s) => s.passed).length;
  const all = ok === scores.length;
  return <span className={`badge ${all ? 'green' : 'red'}`}>{all ? '✓' : '✕'} {ok}/{scores.length}</span>;
}

