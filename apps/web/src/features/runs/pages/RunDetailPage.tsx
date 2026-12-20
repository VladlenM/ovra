import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useData } from '@/lib/api-client';
import { ms, num, pct } from '@/lib/format';
import { Icon } from '@/components/icons';
import { Page, PassBar, Rich, Segmented, toast } from '@/components/ui';

const MODE: Record<string, string> = { app: 'Your app', prompt: 'Prompt in Ovra', script: 'Script' };

export function RunDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [filter, setFilter] = useState<'all' | 'failed'>('all');
  const { data: r, reload } = useData<any>(`/runs/${id}`, 2000);
  if (!r) return null;

  const running = r.status === 'running';
  const p = r.progress;
  const finished = p ? p.done + p.failed + p.skipped : r.traces;
  const failedRow = (row: any) => row.state === 'error' || (row.trace && (row.trace.status === 'error' || row.trace.scores.some((s: any) => s.status === 'done' && !s.passed)));
  const rows = r.rows.filter((row: any) => filter === 'all' || failedRow(row));

  const again = async () => {
    try {
      const n = await api<{ id: string }>(`/runs/${id}/again`, { body: {} });
      nav(`/runs/${n.id}`);
    } catch (e: any) {
      toast(e.message);
    }
  };
  const stop = async () => {
    await api(`/runs/${id}/stop`, { body: {} });
    reload();
  };
  const remove = async () => {
    if (!confirm(`Delete “${r.name}” and its traces?`)) return;
    await api(`/runs/${id}`, { method: 'DELETE' });
    nav(`/datasets/${r.datasetId}`);
  };

  return (
    <Page
      crumb={<Link className="crumb" to={`/datasets/${r.datasetId}`}><Icon.back size={14} /> {r.dataset || 'Dataset'}</Link>}
      title={r.name}
      subtitle={`${MODE[r.mode] ?? 'Script'} · ${new Date(r.createdAt).toLocaleString()}`}
      actions={running
        ? <button className="btn" onClick={stop}>Stop</button>
        : <>
            {r.mode !== 'script' && <button className="btn primary" onClick={again}><Icon.play /> Run again</button>}
            <button className="btn" onClick={() => nav(`/datasets/${r.datasetId}/compare?b=${id}`)}>Compare</button>
            <button className="btn ghost danger icon-btn" aria-label="Delete run" title="Delete run" onClick={remove}><Icon.trash /></button>
          </>}
    >
      {p && (running || p.failed > 0 || p.skipped > 0) && (
        <div className={`card run-progress ${running ? 'live' : ''}`}>
          <div className="row">
            <b>{running ? <><span className="spin" /> Running</> : r.status === 'stopped' ? 'Stopped' : 'Finished'}</b>
            <span className="muted">{finished} of {p.total} rows{p.failed ? ` · ${p.failed} failed` : ''}{p.skipped ? ` · ${p.skipped} skipped` : ''}</span>
            <div className="spacer" />
            {r.status === 'stopped' && r.note && <span className="muted" style={{ fontSize: 13 }}>{r.note}</span>}
          </div>
          <div className="progress-bar">
            <span className="ok" style={{ width: `${(p.done / p.total) * 100}%` }} />
            <span className="bad" style={{ width: `${(p.failed / p.total) * 100}%` }} />
          </div>
        </div>
      )}

      {r.previous && (
        <Link to={`/datasets/${r.datasetId}/compare?a=${r.previous.id}&b=${id}`} className="card vs-prev">
          <div>
            <div className="muted" style={{ fontSize: 12.5 }}>Compared with {r.previous.name}</div>
            <b>{r.previous.counts ? headline(r.previous.counts) : 'Waiting for this run to finish…'}</b>
          </div>
          <span className="vs-open">Open comparison →</span>
        </Link>
      )}

      <div className="grid grid-4" style={{ marginBottom: 18 }}>
        <div className="card stat"><div className="stat-label">Checks passed</div><div className="stat-value">{pct(r.passed, r.checks)}</div><div className="stat-sub">{r.passed} of {r.checks}</div></div>
        <div className="card stat"><div className="stat-label">Average time</div><div className="stat-value">{ms(r.avgMs)}</div><div className="stat-sub">per row</div></div>
        <div className="card stat"><div className="stat-label">Tokens</div><div className="stat-value">{num(r.tokens)}</div><div className="stat-sub">whole run</div></div>
        <div className="card stat"><div className="stat-label">Errors</div><div className="stat-value">{r.errors + (p?.failed ?? 0)}</div><div className="stat-sub">rows that failed</div></div>
      </div>

      {!!r.perEvaluator.length && (
        <div className="card card-pad" style={{ marginBottom: 18 }}>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 18 }}>
            {r.perEvaluator.map((e: any) => (
              <div key={e.id}><div style={{ fontWeight: 600, marginBottom: 6 }}>{e.name}</div><PassBar passed={e.passed} total={e.n} /></div>
            ))}
          </div>
        </div>
      )}

      {r.mode !== 'script' && <RunSource run={r} />}

      <div className="row" style={{ marginBottom: 12 }}>
        <Segmented value={filter} onChange={setFilter} options={[['all', `All rows · ${r.rows.length}`], ['failed', `Problems · ${r.rows.filter(failedRow).length}`]]} />
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        <table className="table">
          <thead><tr><th style={{ width: '26%' }}>Input</th><th style={{ width: '20%' }}>Expected</th><th>Answer</th><th style={{ width: 210 }}>Checks</th></tr></thead>
          <tbody>
            {rows.map((row: any) => (
              <tr key={row.itemId} className={row.trace ? 'clickable' : ''} onClick={() => row.trace && nav(`/traces/${row.trace.traceId}`)}>
                <td><div className="clamp" style={{ WebkitLineClamp: 3 }}>{row.input}</div></td>
                <td className="muted"><div className="clamp" style={{ WebkitLineClamp: 3 }}>{row.expected || <span className="faint">—</span>}</div></td>
                <td>{answerCell(row)}</td>
                <td>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {row.trace?.scores.map((s: any) => (
                      <span key={s.evaluatorId} className={`badge ${s.status !== 'done' ? '' : s.passed ? 'green' : 'red'}`} title={s.reason}>{s.status === 'pending' ? '…' : s.status !== 'done' ? '·' : s.passed ? '✓' : '✕'} {s.name}</span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <div className="empty">{filter === 'failed' ? 'No problems: every row ran and passed every check.' : 'No rows.'}</div>}
      </div>
    </Page>
  );
}

function answerCell(row: any) {
  if (row.state === 'running') return <span className="muted"><span className="spin" /> Running…</span>;
  if (row.state === 'pending') return <span className="faint">Waiting</span>;
  if (row.state === 'skipped') return <span className="faint">Skipped{row.error ? ` · ${row.error}` : ''}</span>;
  if (row.state === 'error' && !row.trace) return <span className="row-error">{row.error}</span>;
  if (!row.trace) return <span className="faint">Not run</span>;
  if (row.trace.status === 'error') return <span className="row-error">{row.trace.error ?? row.error ?? 'Error'}</span>;
  return (
    <>
      <div className="clamp" style={{ WebkitLineClamp: 4 }}><Rich text={row.trace.output ?? ''} /></div>
      {!!row.unanswered?.length && (
        <div className="row-warn" title="The model called a tool with an input this row has no answer for. Add one on the row's Tools tab.">
          No recorded answer for {[...new Set(row.unanswered)].join(', ')}
        </div>
      )}
    </>
  );
}

/** What produced the answers, so a run can be understood (and repeated) months later. */
function RunSource({ run }: { run: any }) {
  const c = run.config ?? {};
  return (
    <details className="card card-pad run-source">
      <summary>{run.mode === 'app' ? <>Endpoint <span className="mono">{c.url}</span></> : <>Prompt · <span className="mono">{c.model}</span><span className="faint"> · {c.useTools === false ? 'row tools off' : 'tool calls answered from row tools'}</span></>}</summary>
      {run.mode === 'prompt' && (
        <div className="run-source-body">
          {c.system && <><div className="label">System prompt</div><pre>{c.system}</pre></>}
          <div className="label">Message for each row</div><pre>{c.template}</pre>
        </div>
      )}
      {run.mode === 'app' && <div className="run-source-body muted" style={{ fontSize: 13 }}>{c.concurrency} rows at a time. Each request was signed with your Ovra API key.</div>}
    </details>
  );
}

function headline(c: Record<string, number>) {
  const parts = [];
  if (c.better) parts.push(`fixed ${c.better} ${c.better === 1 ? 'answer' : 'answers'}`);
  if (c.worse) parts.push(`broke ${c.worse}`);
  if (c.mixed) parts.push(`changed ${c.mixed} both ways`);
  if (!parts.length) return c.reworded ? `No result changed; ${c.reworded} reworded.` : 'Same results.';
  return `This run ${parts.join(' and ')}.`;
}
