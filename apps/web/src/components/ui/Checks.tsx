/** Compact verdict for lists: finished scores only, with a hint while an AI judge is still working. */
export function Checks({ scores }: { scores: { passed: boolean; status?: string }[] }) {
  if (!scores?.length) return <span className="faint">—</span>;
  const done = scores.filter((s) => (s.status ?? 'done') === 'done');
  const busy = scores.length - done.length;
  if (!done.length) return <span className="badge">{busy ? '…' : '—'}</span>;
  const ok = done.filter((s) => s.passed).length;
  const all = ok === done.length;
  return (
    <span className={`badge ${all ? 'green' : 'red'}`} title={busy ? `${busy} still being judged or waiting` : undefined}>
      {all ? '✓' : '✕'} {ok}/{done.length}{busy ? ' …' : ''}
    </span>
  );
}
