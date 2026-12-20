import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useData } from '@/lib/api-client';
import { ms, num } from '@/lib/format';
import { Icon } from '@/components/icons';
import { Page, Rich, Segmented } from '@/components/ui';

type Verdict = 'better' | 'worse' | 'mixed' | 'reworded' | 'same' | 'missing';
type Score = { evaluatorId: string; name: string; status: string; passed: boolean; reason: string };
type Trace = { traceId: string; status: string; error: string | null; output: string | null; durationMs: number; inputTokens: number | null; outputTokens: number | null; scores: Score[] };
type Row = { itemId: string; input: string; expected: string; a: Trace | null; b: Trace | null; verdict: Verdict; flipped: string[] };
type Side = { id: string; name: string; createdAt: number; items: number; errors: number; avgMs: number | null; avgTokens: number | null; pending: number };
type Data = {
  dataset: { id: string; name: string };
  a: Side; b: Side;
  evaluators: { id: string; name: string; kind: string; a: { n: number; passed: number }; b: { n: number; passed: number } }[];
  counts: Record<Verdict, number>;
  rows: Row[];
};

const LABEL: Record<Verdict, string> = { better: 'Better', worse: 'Worse', mixed: 'Mixed', reworded: 'Reworded', same: 'Same', missing: 'Not in both' };
type Filter = 'changed' | 'worse' | 'better' | 'all';

/**
 * Two runs, one question: what did B change?
 * Not a table of numbers: a verdict first, then only the rows whose result moved, answers side by side.
 */
export function ComparePage() {
  const { id: datasetId } = useParams();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const a = params.get('a');
  const b = params.get('b');
  const runs = useData<{ id: string; name: string; createdAt: number; traces: number }[]>(`/datasets/${datasetId}/runs`);
  const { data, error } = useData<Data>(a && b ? `/compare?a=${a}&b=${b}` : null, 4000);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [focus, setFocus] = useState(0);
  const cards = useRef<(HTMLDivElement | null)[]>([]);

  // Missing a run: B = the newest run with answers, A = the one with answers before it (runs that never ran are skipped).
  useEffect(() => {
    if ((a && b) || !runs.data || runs.data.length < 2) return;
    const withAnswers = runs.data.filter((r) => r.traces > 0);
    const bRun = b ? runs.data.find((r) => r.id === b) : withAnswers[0];
    const aRun = a ? runs.data.find((r) => r.id === a) : withAnswers.find((r) => r.id !== bRun?.id && r.createdAt < (bRun?.createdAt ?? Infinity)) ?? withAnswers.find((r) => r.id !== bRun?.id);
    if (aRun && bRun) setParams({ a: aRun.id, b: bRun.id }, { replace: true });
  }, [a, b, runs.data]);

  const changed = (v: Verdict) => v === 'better' || v === 'worse' || v === 'mixed';
  const active: Filter = filter ?? (data ? (data.counts.worse || data.counts.mixed ? 'worse' : data.counts.better ? 'changed' : 'all') : 'all');
  const rows = useMemo(() => (data?.rows ?? []).filter((r) =>
    active === 'all' ? true : active === 'worse' ? r.verdict === 'worse' || r.verdict === 'mixed' : active === 'better' ? r.verdict === 'better' || r.verdict === 'mixed' : changed(r.verdict)), [data, active]);

  // j / k to move between rows.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      if (e.key !== 'j' && e.key !== 'k') return;
      const next = Math.max(0, Math.min(rows.length - 1, focus + (e.key === 'j' ? 1 : -1)));
      setFocus(next);
      cards.current[next]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rows, focus]);
  useEffect(() => setFocus(0), [active, a, b]);

  if (runs.data && runs.data.length < 2) {
    return (
      <Page crumb={<Link className="crumb" to={`/datasets/${datasetId}`}><Icon.back size={14} /> Dataset</Link>} title="Compare runs">
        <div className="card empty"><h3>Two runs needed</h3><p>Run the dataset again after a change, then compare the two runs here.</p></div>
      </Page>
    );
  }

  const pick = (side: 'a' | 'b', id: string) => setParams({ a: side === 'a' ? id : a!, b: side === 'b' ? id : b! });

  return (
    <Page
      crumb={<Link className="crumb" to={`/datasets/${datasetId}`}><Icon.back size={14} /> {data?.dataset.name ?? 'Dataset'}</Link>}
      title="Compare runs"
      subtitle="What changed from A to B, row by row."
    >
      <div className="cmp-pick">
        <RunSelect side="a" value={a} runs={runs.data ?? []} other={b} onChange={(id) => pick('a', id)} />
        <button className="btn ghost cmp-swap" title="Swap A and B" onClick={() => setParams({ a: b!, b: a! })}>⇄</button>
        <RunSelect side="b" value={b} runs={runs.data ?? []} other={a} onChange={(id) => pick('b', id)} />
      </div>

      {error && <div className="card card-pad" style={{ color: 'var(--red)' }}>{error}</div>}
      {data && (
        <>
          <div className="card cmp-verdict">
            <div className="cmp-headline">{headline(data.counts)}</div>
            <div className="cmp-counts">
              <Count n={data.counts.better} label="better" cls="up" />
              <Count n={data.counts.worse} label="worse" cls="down" />
              {!!data.counts.mixed && <Count n={data.counts.mixed} label="mixed" cls="mixed" />}
              <Count n={data.counts.reworded} label="reworded" />
              <Count n={data.counts.same} label="same" />
              {!!data.counts.missing && <Count n={data.counts.missing} label="not in both runs" />}
            </div>
            <table className="cmp-metrics">
              <thead><tr><th /><th><span className="cmp-letter">A</span></th><th><span className="cmp-letter b">B</span></th><th>Change</th></tr></thead>
              <tbody>
                {data.evaluators.map((e) => <Metric key={e.id} label={e.name} tag={e.kind === 'decision' ? 'AI judge' : undefined} a={rate(e.a)} b={rate(e.b)} fmt={(v) => `${Math.round(v * 100)}%`} higherIsBetter />)}
                <Metric label="Average time" a={data.a.avgMs} b={data.b.avgMs} fmt={ms} />
                <Metric label="Tokens per answer" a={data.a.avgTokens} b={data.b.avgTokens} fmt={(v) => num(Math.round(v))} />
                {(data.a.errors > 0 || data.b.errors > 0) && <Metric label="Errors" a={data.a.errors} b={data.b.errors} fmt={(v) => String(v)} />}
              </tbody>
            </table>
            {(data.a.pending > 0 || data.b.pending > 0) && <div className="cmp-pending"><span className="spin" /> The AI judge is still scoring {data.a.pending + data.b.pending} answers. This page updates by itself.</div>}
          </div>

          <div className="row cmp-bar">
            <Segmented value={active} onChange={setFilter} options={[
              ['worse', `Worse · ${data.counts.worse + data.counts.mixed}`],
              ['better', `Better · ${data.counts.better + data.counts.mixed}`],
              ['changed', `Changed · ${data.counts.better + data.counts.worse + data.counts.mixed}`],
              ['all', `All · ${data.rows.length}`],
            ]} />
            <div className="spacer" />
            <span className="faint" style={{ fontSize: 12.5 }}><kbd>j</kbd> <kbd>k</kbd> to move</span>
          </div>

          {rows.map((r, i) => (
            <div key={r.itemId} ref={(el) => { cards.current[i] = el; }} className={`card cmp-row v-${r.verdict} ${i === focus ? 'focus' : ''}`} onClick={() => setFocus(i)}>
              <div className="cmp-row-head">
                <span className={`cmp-badge v-${r.verdict}`}>{r.verdict === 'better' ? '▲ ' : r.verdict === 'worse' ? '▼ ' : ''}{LABEL[r.verdict]}</span>
                <Clamp className="cmp-input" text={r.input} />
              </div>
              {r.expected && <div className="cmp-expected"><span>Expected</span><Clamp text={r.expected} /></div>}
              <div className="cmp-sides">
                <Answer side="a" t={r.a} flipped={r.flipped} onOpen={(id) => nav(`/traces/${id}`)} />
                <Answer side="b" t={r.b} flipped={r.flipped} other={r.a} onOpen={(id) => nav(`/traces/${id}`)} />
              </div>
            </div>
          ))}
          {!rows.length && (
            <div className="card empty">
              <h3>{active === 'worse' ? 'Nothing got worse' : active === 'better' ? 'Nothing got better' : 'No result changed'}</h3>
              <p>{active === 'all' ? 'This dataset has no rows.' : <button className="link-btn" onClick={() => setFilter('all')}>Show all rows</button>}</p>
            </div>
          )}
        </>
      )}
    </Page>
  );
}

function RunSelect({ side, value, runs, other, onChange }: { side: 'a' | 'b'; value: string | null; runs: { id: string; name: string; createdAt: number }[]; other: string | null; onChange: (id: string) => void }) {
  return (
    <label className={`cmp-run side-${side}`}>
      <span className="cmp-letter">{side.toUpperCase()}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {runs.map((r) => <option key={r.id} value={r.id} disabled={r.id === other}>{r.name} · {new Date(r.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</option>)}
      </select>
    </label>
  );
}

function Answer({ side, t, flipped, other, onOpen }: { side: 'a' | 'b'; t: Trace | null; flipped: string[]; other?: Trace | null; onOpen: (id: string) => void }) {
  if (!t) return <div className={`cmp-answer side-${side} empty-side`}><span className="cmp-letter">{side.toUpperCase()}</span><span className="faint">Not run</span></div>;
  const otherScore = (id: string) => other?.scores.find((s) => s.evaluatorId === id);
  return (
    <div className={`cmp-answer side-${side}`}>
      <div className="cmp-answer-text">
        <span className="cmp-letter">{side.toUpperCase()}</span>
        {t.status === 'error' ? <span className="badge red">{t.error ?? 'Error'}</span> : <Clamp text={t.output ?? ''} lines={8} />}
      </div>
      <div className="cmp-scores">
        {t.scores.map((s) => {
          const moved = flipped.includes(s.evaluatorId) && side === 'b';
          const before = moved ? otherScore(s.evaluatorId) : null;
          const cls = s.status !== 'done' ? 'wait' : s.passed ? 'ok' : 'bad';
          return (
            <span key={s.evaluatorId} className={`cmp-score ${cls} ${moved ? 'moved' : ''}`} title={s.reason}>
              {before && <em>{before.passed ? '✓' : '✕'} →</em>}
              {s.status === 'pending' ? <span className="spin" /> : s.status === 'done' ? (s.passed ? '✓' : '✕') : '…'} {s.name}
            </span>
          );
        })}
      </div>
      <div className="cmp-foot">
        <span>{ms(t.durationMs)}</span>
        <span>{num((t.inputTokens ?? 0) + (t.outputTokens ?? 0))} tokens</span>
        <button className="link-btn" onClick={(e) => (e.stopPropagation(), onOpen(t.traceId))}>Trace →</button>
      </div>
    </div>
  );
}

/** Long text, clamped to a few lines; click to see all. */
function Clamp({ text, lines = 2, className = '' }: { text: string; lines?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > lines * 90 || text.split('\n').length > lines;
  return (
    <div className={`clamp ${className} ${open ? 'open' : ''}`} style={open ? undefined : { WebkitLineClamp: lines }} onClick={(e) => long && (e.stopPropagation(), setOpen(!open))} title={long && !open ? 'Click to read all' : undefined}>
      <Rich text={text} />
    </div>
  );
}

function Count({ n, label, cls = '' }: { n: number; label: string; cls?: string }) {
  return <span className={`cmp-count ${cls} ${n ? '' : 'zero'}`}><b>{n}</b> {label}</span>;
}

function Metric({ label, tag, a, b, fmt, higherIsBetter }: { label: string; tag?: string; a: number | null; b: number | null; fmt: (v: number) => string; higherIsBetter?: boolean }) {
  const diff = a != null && b != null ? b - a : null;
  const good = diff == null || Math.abs(diff) < 1e-9 ? null : higherIsBetter ? diff > 0 : diff < 0;
  const rel = diff != null && a ? Math.round((diff / a) * 100) : null;
  return (
    <tr>
      <td className="cmp-metric-label">{label}{tag && <span className="tag">{tag}</span>}</td>
      <td className="num">{a == null ? '—' : fmt(a)}</td>
      <td className="num">{b == null ? '—' : fmt(b)}</td>
      <td className="num">{good == null ? <span className="faint">—</span> : <span className={`cmp-delta ${good ? 'up' : 'down'}`}>{higherIsBetter ? `${diff! > 0 ? '+' : '−'}${Math.round(Math.abs(diff!) * 100)} pts` : `${rel! > 0 ? '+' : '−'}${Math.abs(rel!)}%`}</span>}</td>
    </tr>
  );
}

const rate = (s: { n: number; passed: number }) => (s.n ? s.passed / s.n : null);

function headline(c: Record<Verdict, number>) {
  const parts = [];
  if (c.better) parts.push(`fixed ${c.better} ${c.better === 1 ? 'answer' : 'answers'}`);
  if (c.worse) parts.push(`broke ${c.worse}`);
  if (c.mixed) parts.push(`changed ${c.mixed} both ways`);
  if (!parts.length) return c.reworded ? `B reworded ${c.reworded} ${c.reworded === 1 ? 'answer' : 'answers'}, no result changed.` : 'B and A give the same results.';
  return `B ${parts.join(' and ')}.`;
}
