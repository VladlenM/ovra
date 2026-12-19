type Day = { date: number; traces: number; errors: number; failed: number };

/** Seven bars, one per day. The red part is traces with a failed check or an error. */
export function WeekChart({ days }: { days: Day[] }) {
  const max = Math.max(1, ...days.map((d) => d.traces));
  return (
    <div>
      <div className="chart">
        {days.map((d) => {
          const bad = Math.min(d.traces, Math.max(d.failed, d.errors));
          const label = new Date(d.date).toLocaleDateString(undefined, { weekday: 'short' });
          return (
            <div key={d.date} className="chart-col" title={`${new Date(d.date).toLocaleDateString()} · ${d.traces} traces, ${bad} with problems`}>
              <div className="chart-value">{d.traces || ''}</div>
              <div className={`chart-bar ${d.traces ? '' : 'zero'}`} style={{ height: `${(d.traces / max) * 100}%` }}>
                {bad > 0 && <div className="chart-bad" style={{ height: `${(bad / d.traces) * 100}%` }} />}
              </div>
              <div className="chart-label">{label}</div>
            </div>
          );
        })}
      </div>
      <div className="legend">
        <span><i style={{ background: 'var(--accent)' }} /> Traces</span>
        <span><i style={{ background: 'var(--red)' }} /> Failed a check or errored</span>
      </div>
    </div>
  );
}
