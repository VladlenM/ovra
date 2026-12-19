import { Span, label } from '../lib/genai';

export function SpanPanel({ span }: { span: Span }) {
  const a = span.attributes;
  const pretty = (v: unknown) => {
    try { return JSON.stringify(typeof v === 'string' ? JSON.parse(v) : v, null, 2); } catch { return String(v); }
  };
  const highlights: [string, unknown][] = [
    ['Input', a['gen_ai.input.messages']],
    ['Output', a['gen_ai.output.messages']],
    ['Arguments', a['gen_ai.tool.call.arguments']],
    ['Result', a['gen_ai.tool.call.result']],
  ].filter(([, v]) => v != null) as any;
  return (
    <div style={{ borderTop: '1px solid var(--line)', marginTop: 12, paddingTop: 14 }}>
      <div style={{ fontWeight: 600, marginBottom: 8 }}>{label(span)}</div>
      {span.statusMessage && <div className="badge red" style={{ marginBottom: 10 }}>{span.statusMessage}</div>}
      {highlights.map(([k, v]) => (
        <div key={k} style={{ marginBottom: 10 }}>
          <div className="label">{k}</div>
          <div className="raw">{pretty(v)}</div>
        </div>
      ))}
      <details>
        <summary className="muted" style={{ cursor: 'pointer', fontSize: 13 }}>All attributes</summary>
        <div className="raw" style={{ marginTop: 8 }}>{pretty(a)}</div>
      </details>
    </div>
  );
}

