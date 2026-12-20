import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useData } from '@/lib/api-client';
import { ms, num, pct } from '@/lib/format';
import { Icon } from '@/components/icons';
import { Page, PassBar, Segmented } from '@/components/ui';

export function RunDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: r } = useData<any>(`/runs/${id}`, 3000);
  const [filter, setFilter] = useState<'all' | 'failed'>('all');
  if (!r) return null;

  const rows = r.rows.filter((row: any) => filter === 'all' || !row.trace || row.trace.scores.some((s: any) => s.status === 'done' && !s.passed));

  return (
    <Page
      crumb={<Link className="crumb" to={`/datasets/${r.datasetId}`}><Icon.back size={14} /> Dataset</Link>}
      title={r.name}
      subtitle={`${r.traces} of ${r.rows.length} items ran · ${new Date(r.createdAt).toLocaleString()}`}
      actions={<><button className="btn" onClick={() => nav(`/datasets/${r.datasetId}/compare?b=${id}`)}>Compare with another run</button><button className="btn danger" onClick={async () => { await api(`/runs/${id}`, { method: 'DELETE' }); nav(`/datasets/${r.datasetId}`); }}><Icon.trash /> Delete run</button></>}
    >
      <div className="grid grid-4" style={{ marginBottom: 22 }}>
        <div className="card stat"><div className="stat-label">Checks passed</div><div className="stat-value">{pct(r.passed, r.checks)}</div><div className="stat-sub">{r.passed} of {r.checks}</div></div>
        <div className="card stat"><div className="stat-label">Average time</div><div className="stat-value">{ms(r.avgMs)}</div><div className="stat-sub">per item</div></div>
        <div className="card stat"><div className="stat-label">Tokens</div><div className="stat-value">{num(r.tokens)}</div><div className="stat-sub">whole run</div></div>
        <div className="card stat"><div className="stat-label">Errors</div><div className="stat-value">{r.errors}</div><div className="stat-sub">failed calls</div></div>
      </div>

      {!!r.perEvaluator.length && (
        <div className="card card-pad" style={{ marginBottom: 22 }}>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 18 }}>
            {r.perEvaluator.map((e: any) => (
              <div key={e.id}><div style={{ fontWeight: 600, marginBottom: 6 }}>{e.name}</div><PassBar passed={e.passed} total={e.n} /></div>
            ))}
          </div>
        </div>
      )}

      <div className="row" style={{ marginBottom: 12 }}>
        <Segmented value={filter} onChange={setFilter} options={[['all', 'All items'], ['failed', 'Only failures']]} />
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        <table className="table">
          <thead><tr><th style={{ width: '24%' }}>Input</th><th style={{ width: '24%' }}>Expected</th><th>Answer</th><th style={{ width: 210 }}>Checks</th></tr></thead>
          <tbody>
            {rows.map((row: any) => (
              <tr key={row.itemId} className={row.trace ? 'clickable' : ''} onClick={() => row.trace && nav(`/traces/${row.trace.traceId}`)}>
                <td>{row.input}</td>
                <td className="muted">{row.expected || <span className="faint">—</span>}</td>
                <td>{row.trace ? (row.trace.status === 'error' ? <span className="badge red">{row.trace.error ?? 'Error'}</span> : row.trace.output) : <span className="faint">Not run</span>}</td>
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
        {!rows.length && <div className="empty">Every item passed every check.</div>}
      </div>
    </Page>
  );
}
