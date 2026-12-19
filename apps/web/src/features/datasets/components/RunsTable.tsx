import { useNavigate } from 'react-router-dom';
import { Icon } from '@/components/icons';
import { PassBar } from '@/components/ui';
import { ago, ms, num } from '@/lib/format';

export function RunsTable({ runs, onRun }: { runs: any[]; onRun: () => void }) {
  const nav = useNavigate();
  if (!runs.length) return (
    <div className="card empty">
      <Icon.play />
      <h3>No runs yet</h3>
      <p>A run sends every row through your app and scores the answers with your evaluators.</p>
      <button className="btn primary" style={{ marginTop: 10 }} onClick={onRun}>How to start a run</button>
    </div>
  );
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      <table className="table">
        <thead>
          <tr><th>Run</th><th style={{ width: '30%' }}>Checks passed</th><th className="num">Avg time</th><th className="num">Tokens</th><th className="num">Errors</th></tr>
        </thead>
        <tbody>
          {runs.map((r, i) => {
            const prev = runs[i + 1];
            const rate = r.checks ? r.passed / r.checks : 0;
            const delta = prev?.checks ? rate - prev.passed / prev.checks : null;
            return (
              <tr key={r.id} className="clickable" onClick={() => nav(`/runs/${r.id}`)}>
                <td><div style={{ fontWeight: 600 }}>{r.name}</div><div className="faint" style={{ fontSize: 12 }}>{ago(r.createdAt)} · {r.traces} items</div></td>
                <td>
                  <PassBar passed={r.passed} total={r.checks} />
                  {delta != null && Math.abs(delta) > 0.001 && <div style={{ fontSize: 12, marginTop: 4, color: delta > 0 ? 'var(--green)' : 'var(--red)' }}>{delta > 0 ? '▲' : '▼'} {Math.abs(Math.round(delta * 100))} pts vs previous run</div>}
                </td>
                <td className="num">{ms(r.avgMs)}</td>
                <td className="num">{num(r.tokens)}</td>
                <td className="num">{r.errors ? <span className="badge red">{r.errors}</span> : '0'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

