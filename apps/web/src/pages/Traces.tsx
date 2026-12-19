import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConnectSteps } from '../connect';
import { Checks, Page, Segmented, ago, ms, num, pct, useData } from '../ui';

type Trace = {
  traceId: string; name: string; model: string | null; input: string | null; output: string | null;
  inputTokens: number | null; outputTokens: number | null; durationMs: number; status: string;
  tools: string[]; startedAt: number; scores: { passed: boolean }[];
};

export function Traces() {
  const nav = useNavigate();
  const [status, setStatus] = useState<'all' | 'error' | 'failed'>('all');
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

  if (o && !o.everReceived) return <Onboarding apiKey={o.firstKey} />;

  return (
    <Page title="Traces" subtitle="Every call your app makes to a model, with what went in, what came out and how it scored.">
      <div className="grid grid-4" style={{ marginBottom: 22 }}>
        <Stat label="Traces" value={num(o?.last24h.traces)} sub="last 24 hours" />
        <Stat label="Checks passed" value={pct(o?.last24h.passed ?? 0, o?.last24h.scored ?? 0)} sub={`${num(o?.last24h.passed)} of ${num(o?.last24h.scored)} checks`} />
        <Stat label="Average time" value={ms(o?.last24h.avgMs)} sub="per trace" />
        <Stat label="Tokens" value={num(o?.last24h.tokens)} sub={`${num(o?.last24h.errors ?? 0)} errors`} />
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
              <th style={{ width: 120 }}>When</th>
              <th>Input</th>
              <th>Output</th>
              <th style={{ width: 90 }}>Checks</th>
              <th className="num" style={{ width: 90 }}>Time</th>
              <th className="num" style={{ width: 90 }}>Tokens</th>
            </tr>
          </thead>
          <tbody>
            {traces.data?.map((t) => (
              <tr key={t.traceId} className="clickable" onClick={() => nav(`/traces/${t.traceId}`)}>
                <td>
                  <div style={{ fontWeight: 550 }}>{t.name}</div>
                  <div className="faint" style={{ fontSize: 12 }}>{ago(t.startedAt)}</div>
                </td>
                <td><div className="clip">{t.input ?? <span className="faint">—</span>}</div></td>
                <td>
                  {t.status === 'error' ? <span className="badge red">Error</span> : <div className="clip muted">{t.output ?? '—'}</div>}
                  {!!t.tools.length && <div style={{ marginTop: 4 }}>{t.tools.map((x) => <span key={x} className="badge amber" style={{ marginRight: 4 }}>⚙ {x}</span>)}</div>}
                </td>
                <td><Checks scores={t.scores} /></td>
                <td className="num">{ms(t.durationMs)}</td>
                <td className="num muted">{num((t.inputTokens ?? 0) + (t.outputTokens ?? 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {traces.data && !traces.data.length && <div className="empty">Nothing matches these filters.</div>}
      </div>
    </Page>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-sub">{sub}</div>
    </div>
  );
}

function Onboarding({ apiKey }: { apiKey: string }) {
  return (
    <Page title="Welcome to Ovra" subtitle="Connect your app and your first trace shows up here in seconds. Nothing leaves your machine.">
      <div className="grid" style={{ gridTemplateColumns: '1fr 300px', alignItems: 'start' }}>
        <div className="card card-pad"><ConnectSteps apiKey={apiKey} /></div>
        <div className="card card-pad">
          <div className="listening"><span className="pulse" /> Waiting for your first trace…</div>
          <p className="muted" style={{ marginTop: 14 }}>No app handy? Run the demo agent from the Ovra folder. It needs no model key.</p>
          <div className="code" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{`OVRA_API_KEY=${apiKey} \\\nnpm run demo`}</div>
          <p className="faint" style={{ fontSize: 12.5, marginTop: 14 }}>This page updates on its own.</p>
        </div>
      </div>
    </Page>
  );
}
