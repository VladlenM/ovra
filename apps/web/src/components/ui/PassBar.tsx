import { pct } from '@/lib/format';

export function PassBar({ passed, total }: { passed: number; total: number }) {
  return (
    <div className="row" style={{ gap: 8 }}>
      <div className="bar" style={{ flex: 1 }}><i style={{ width: total ? `${(passed / total) * 100}%` : 0 }} /></div>
      <span className="nowrap" style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{pct(passed, total)}</span>
    </div>
  );
}

