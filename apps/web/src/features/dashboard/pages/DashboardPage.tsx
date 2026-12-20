import { Link } from 'react-router-dom';
import { StatCard } from '@/components/StatCard';
import { Page, PassBar } from '@/components/ui';
import { useData } from '@/lib/api-client';
import { ago, ms, num, pct } from '@/lib/format';
import { ConnectCard } from '../components/ConnectCard';
import { Hero } from '../components/Hero';
import { WeekChart } from '../components/WeekChart';

export function DashboardPage() {
  const { data: d } = useData<any>('/dashboard', 4000);
  if (!d) return null;
  const hasData = d.everReceived;

  if (!hasData) {
    return (
      <div className="page">
        <Hero compact={false} />
        <ConnectCard apiKey={d.firstKey} />
      </div>
    );
  }

  return (
    <Page title="Overview" subtitle="The last 7 days across all your agents: what ran, what passed, what needs a look.">
      <>
          <div className="grid grid-4">
            <StatCard label="Traces" value={num(d.week.traces)} sub={`${num(d.week.tokens)} tokens`} />
            <StatCard label="Checks passed" value={pct(d.week.passed, d.week.checks)} sub={`${num(d.week.passed)} of ${num(d.week.checks)} checks`} />
            <StatCard label="Average time" value={ms(d.week.avgMs)} sub="per trace" />
            <StatCard label="Errors" value={num(d.week.errors)} sub={d.week.traces ? `${pct(d.week.errors, d.week.traces)} of traces` : '—'} />
          </div>

          <div className="grid dash-row" style={{ gridTemplateColumns: '1.4fr 1fr' }}>
            <div className="card card-pad">
              <div className="row"><b>Traces per day</b><div className="spacer" /><Link className="link" to="/traces">All traces →</Link></div>
              <WeekChart days={d.days} />
            </div>
            <div className="card card-pad">
              <div className="row"><b>Evaluators</b><div className="spacer" /><Link className="link" to="/evaluators">Manage →</Link></div>
              {d.evaluators.length ? (
                <div className="stack">
                  {d.evaluators.map((e: any) => (
                    <div key={e.id}>
                      <div className="row" style={{ marginBottom: 4 }}><span>{e.name}</span><div className="spacer" /><span className="faint" style={{ fontSize: 12 }}>{e.scored} scored</span></div>
                      <PassBar passed={e.passed} total={e.scored} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">No checks yet. <Link className="link" to="/evaluators">Add an evaluator</Link> and every new trace gets scored.</p>
              )}
            </div>
          </div>

          <div className="grid grid-3 dash-row">
            <div className="card card-pad" style={{ gridColumn: 'span 2' }}>
              <div className="row"><b>Needs attention</b><div className="spacer" /><Link className="link" to="/traces?filter=failed">Failed traces →</Link></div>
              {d.failures.length ? (
                <div className="list">
                  {d.failures.map((f: any) => (
                    <Link key={f.traceId} to={`/traces/${f.traceId}`} className="list-row">
                      <span className={`badge ${f.status === 'error' ? 'red' : 'amber'}`}>{f.status === 'error' ? 'Error' : 'Check failed'}</span>
                      <span className="clip-1">{f.input ?? f.name}</span>
                      <span className="faint nowrap" style={{ fontSize: 12 }}>{f.failedChecks ?? ''}</span>
                      <span className="faint nowrap" style={{ fontSize: 12 }}>{ago(f.startedAt)}</span>
                    </Link>
                  ))}
                </div>
              ) : <p className="muted card-empty">Nothing failed in the last 7 days.</p>}
            </div>
            <div className="card card-pad">
              <div className="row"><b>Latest runs</b><div className="spacer" /><Link className="link" to="/datasets">Datasets →</Link></div>
              {d.runs.length ? (
                <div className="stack">
                  {d.runs.slice(0, 4).map((r: any) => (
                    <Link key={r.id} to={`/runs/${r.id}`} className="run-mini">
                      <div className="row" style={{ alignItems: 'baseline' }}><span className="clip-1" style={{ fontWeight: 550 }} title={r.name}>{r.name}</span><div className="spacer" /><span className="faint nowrap" style={{ fontSize: 12 }}>{ago(r.createdAt)}</span></div>
                      <div className="faint" style={{ fontSize: 12, margin: '2px 0 6px' }}>{r.dataset}</div>
                      <PassBar passed={r.passed} total={r.checks} />
                    </Link>
                  ))}
                </div>
              ) : <p className="muted">No experiment runs yet. Create a <Link className="link" to="/datasets">dataset</Link> and run your app against it.</p>}
            </div>
          </div>

          {d.agents.length > 1 && (
            <div className="card dash-row" style={{ overflow: 'hidden' }}>
              <table className="table">
                <thead><tr><th>Agent</th><th className="num">Traces</th><th className="num">Avg time</th><th style={{ width: '30%' }}>Checks passed</th></tr></thead>
                <tbody>
                  {d.agents.map((a: any) => (
                    <tr key={a.name}><td style={{ fontWeight: 550 }}>{a.name}</td><td className="num">{a.traces}</td><td className="num">{ms(a.avgMs)}</td><td><PassBar passed={a.passed} total={a.checks} /></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </>
    </Page>
  );
}
