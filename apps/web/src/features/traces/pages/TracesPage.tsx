import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { StatCard } from '@/components/StatCard';
import { useData } from '@/lib/api-client';
import { ago, ms, num, pct } from '@/lib/format';
import { Checks, Page, Rich, Segmented } from '@/components/ui';
import { Icon } from '@/components/icons';

type Trace = {
  traceId: string; name: string; model: string | null; input: string | null; output: string | null;
  inputTokens: number | null; outputTokens: number | null; durationMs: number; status: string;
  tools: string[]; startedAt: number; scores: { passed: boolean }[];
};

export function TracesPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const initial = params.get('filter');
  const [status, setStatus] = useState<'all' | 'error' | 'failed'>(initial === 'failed' || initial === 'error' ? initial : 'all');
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const query = useMemo(() => {
    const p = new URLSearchParams({ limit: '100' });
    if (status !== 'all') p.set('status', status);
    if (name) p.set('name', name);
    if (search) p.set('search', search);
    return `/traces?${p}`;
  }, [status, name, search]);

  const overview = useData<any>('/overview', 3000);
  const traces = useData<Trace[]>(query, 3000);
  const names = useData<string[]>('/trace-names', 10000);
  const o = overview.data;


  return (
    <Page title="Traces" subtitle="Every call your app makes to a model, with what went in, what came out and how it scored.">
      <div className="grid grid-4" style={{ marginBottom: 22 }}>
        <StatCard label="Traces" value={num(o?.last24h.traces)} sub="last 24 hours" />
        <StatCard label="Checks passed" value={pct(o?.last24h.passed ?? 0, o?.last24h.scored ?? 0)} sub={`${num(o?.last24h.passed)} of ${num(o?.last24h.scored)} checks`} />
        <StatCard label="Average time" value={ms(o?.last24h.avgMs)} sub="per trace" />
        <StatCard label="Tokens" value={num(o?.last24h.tokens)} sub={`${num(o?.last24h.errors ?? 0)} errors`} />
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <Segmented value={status} onChange={setStatus} options={[['all', 'All'], ['failed', 'Failed checks'], ['error', 'Errors']]} />
        {!!names.data?.length && names.data.length > 1 && (
          <select className="select" style={{ width: 'auto' }} value={name} onChange={(e) => setName(e.target.value)}>
            <option value="">All agents</option>
            {names.data.map((n) => <option key={n}>{n}</option>)}
          </select>
        )}
        <div className="spacer" />
        <input className="input search" placeholder="Search input or output" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 190 }}>Agent</th>
              <th style={{ width: '34%' }}>Input</th>
              <th>Output</th>
              <th style={{ width: 84 }}>Checks</th>
              <th className="num" style={{ width: 80 }}>Time</th>
              <th className="num" style={{ width: 84 }}>Tokens</th>
            </tr>
          </thead>
          <tbody>
            {traces.data?.map((t) => (
              <tr key={t.traceId} className="clickable" onClick={() => nav(`/traces/${t.traceId}`)}>
                <td>
                  <div className="clip-1" style={{ fontWeight: 550 }} title={t.name}>{t.name}</div>
                  <div className="faint" style={{ fontSize: 12 }}>{ago(t.startedAt)}</div>
                </td>
                <td><div className="clip">{t.input ?? <span className="faint">—</span>}</div></td>
                <td>
                  {t.status === 'error' ? <span className="badge red">Error</span> : <div className="clip muted">{t.output ? <Rich text={t.output} /> : '—'}</div>}
                  {!!t.tools.length && <div className="tool-line clip-1" title={t.tools.join(', ')}><Icon.tool size={12} /> {t.tools.join(' · ')}</div>}
                </td>
                <td><Checks scores={t.scores} /></td>
                <td className="num">{ms(t.durationMs)}</td>
                <td className="num muted">{num((t.inputTokens ?? 0) + (t.outputTokens ?? 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {traces.data && !traces.data.length && (
          <div className="empty">{o && !o.everReceived ? <>No traces yet. The <Link to="/" className="link">dashboard</Link> shows how to connect your app.</> : 'Nothing matches these filters.'}</div>
        )}
      </div>
    </Page>
  );
}

