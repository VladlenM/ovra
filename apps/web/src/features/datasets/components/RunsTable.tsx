import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '@/components/icons';
import { PassBar } from '@/components/ui';
import { ago, ms, num } from '@/lib/format';

const MODE: Record<string, string> = { app: 'Your app', prompt: 'Prompt', script: 'Script' };

/** Runs of a dataset. Tick two to compare them (the older one becomes A). */
export function RunsTable({ datasetId, runs, onRun }: { datasetId: string; runs: any[]; onRun: () => void }) {
  const nav = useNavigate();
  const [picked, setPicked] = useState<string[]>([]);
  if (!runs.length) return (
    <div className="card empty">
      <Icon.play />
      <h3>No runs yet</h3>
      <p>A run sends every row through your app (or a prompt) and scores the answers with your evaluators.</p>
      <button className="btn primary" style={{ marginTop: 10 }} onClick={onRun}><Icon.play /> Run experiment</button>
    </div>
  );

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-2)));
  const compare = () => {
    const [x, y] = picked.map((id) => runs.find((r) => r.id === id)).sort((p, q) => p.createdAt - q.createdAt);
    nav(`/datasets/${datasetId}/compare?a=${x.id}&b=${y.id}`);
  };

  return (
    <>
      {runs.length >= 2 && (
        <div className="row compare-hint">
          <span className="muted">{picked.length === 2 ? 'Ready to compare.' : picked.length === 1 ? 'Pick one more run.' : 'Tick two runs to compare them, or compare the last two.'}</span>
          <div className="spacer" />
          <button className="btn primary sm" onClick={() => (picked.length === 2 ? compare() : nav(`/datasets/${datasetId}/compare`))}>
            {picked.length === 2 ? 'Compare selected' : 'Compare last two'}
          </button>
        </div>
      )}
      <div className="card" style={{ overflow: 'hidden' }}>
        <table className="table">
          <thead>
            <tr>{runs.length >= 2 && <th style={{ width: 36 }} />}<th>Run</th><th style={{ width: '30%' }}>Checks passed</th><th className="num">Avg time</th><th className="num">Tokens</th><th className="num">Errors</th></tr>
          </thead>
          <tbody>
            {runs.map((r, i) => {
              const prev = runs[i + 1];
              const rate = r.checks ? r.passed / r.checks : 0;
              const delta = prev?.checks ? rate - prev.passed / prev.checks : null;
              return (
                <tr key={r.id} className={`clickable ${picked.includes(r.id) ? 'picked' : ''}`} onClick={() => nav(`/runs/${r.id}`)}>
                  {runs.length >= 2 && (
                    <td onClick={(e) => (e.stopPropagation(), toggle(r.id))}>
                      <input type="checkbox" className="pick-box" aria-label={`Pick ${r.name}`} checked={picked.includes(r.id)} readOnly />
                    </td>
                  )}
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.name} {r.status === 'running' && <span className="badge"><span className="spin" /> {r.progress ? `${r.progress.done + r.progress.failed}/${r.progress.total}` : 'running'}</span>}{r.status === 'stopped' && <span className="badge">Stopped</span>}</div>
                    <div className="faint" style={{ fontSize: 12 }}>{MODE[r.mode] ?? 'Script'} · {ago(r.createdAt)} · {r.traces} rows</div>
                  </td>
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
    </>
  );
}
