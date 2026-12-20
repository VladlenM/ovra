import { Link } from 'react-router-dom';

export type ScoreView = { evaluatorId: string; name: string; kind?: 'decision' | 'check'; status?: 'done' | 'pending' | 'waiting' | 'error'; passed: boolean; reason: string };

/** One row per evaluator: the verdict, or what it is waiting for. */
export function ScoreList({ scores }: { scores: ScoreView[] }) {
  return (
    <>
      {scores.map((s) => {
        const status = s.status ?? 'done';
        const icon = status === 'done' ? (s.passed ? '✓' : '✕') : status === 'pending' ? '' : status === 'waiting' ? '…' : '!';
        const cls = status === 'done' ? (s.passed ? 'ok' : 'bad') : status;
        return (
          <div key={s.evaluatorId} className="check">
            <div className={`check-icon ${cls}`}>{status === 'pending' ? <span className="spin" /> : icon}</div>
            <div>
              <div style={{ fontWeight: 600 }}>
                {s.name} {s.kind === 'decision' && <span className="tag">AI judge</span>}
              </div>
              <div className="muted" style={{ fontSize: 13 }}>
                {s.reason}
                {status === 'waiting' && <> <Link to="/settings#judge" style={{ color: 'var(--accent)' }}>Open Settings</Link></>}
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}
