import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Icon, Page, api, ms, num, toast, useData } from '../ui';

type Span = { spanId: string; parentId: string | null; name: string; operation: string | null; startMs: number; endMs: number; status: number; statusMessage: string | null; attributes: Record<string, any> };
type Part = { type: string; content?: string; name?: string; arguments?: unknown; result?: unknown; response?: unknown; id?: string };
type Msg = { role: string; parts?: Part[] };

const parse = (v: unknown): Msg[] => {
  if (Array.isArray(v)) return v;
  try { return JSON.parse(String(v ?? '[]')); } catch { return []; }
};
const systemText = (v: unknown): string => {
  const arr: any = Array.isArray(v) ? v : (() => { try { return JSON.parse(String(v)); } catch { return null; } })();
  if (Array.isArray(arr)) return arr.map((p: any) => p.content ?? (p.parts ?? []).map((x: any) => x.content).join(' ')).join(' ');
  return String(v);
};
const short = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

export function TraceDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: t } = useData<any>(`/traces/${id}`);
  const [selected, setSelected] = useState<string | null>(null);

  const tree = useMemo(() => {
    if (!t) return [];
    const spans: Span[] = t.spans;
    const ids = new Set(spans.map((s) => s.spanId));
    const kids = new Map<string | null, Span[]>();
    for (const s of spans) {
      const p = s.parentId && ids.has(s.parentId) ? s.parentId : null;
      kids.set(p, [...(kids.get(p) ?? []), s]);
    }
    const out: { span: Span; depth: number }[] = [];
    const walk = (p: string | null, depth: number) => {
      for (const s of (kids.get(p) ?? []).sort((a, b) => a.startMs - b.startMs)) {
        out.push({ span: s, depth });
        walk(s.spanId, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [t]);

  if (!t) return null;
  const root = tree[0]?.span;
  const start = Math.min(...t.spans.map((s: Span) => s.startMs));
  const total = Math.max(1, Math.max(...t.spans.map((s: Span) => s.endMs)) - start);
  const messages = [...parse(root?.attributes['gen_ai.input.messages']), ...parse(root?.attributes['gen_ai.output.messages'])];
  const system = root?.attributes['gen_ai.system_instructions'] ?? tree.find((x) => x.span.operation === 'chat')?.span.attributes['gen_ai.system_instructions'];
  const sel = t.spans.find((s: Span) => s.spanId === selected) as Span | undefined;

  return (
    <Page
      crumb={<Link className="crumb" to={t.runId ? `/runs/${t.runId}` : '/'}><Icon.back size={14} /> {t.runId ? 'Experiment run' : 'Traces'}</Link>}
      title={t.name}
      subtitle={<span className="row" style={{ gap: 8 }}>
        {t.status === 'error' ? <span className="badge red">Error</span> : <span className="badge green">Completed</span>}
        <span>{new Date(t.startedAt).toLocaleString()}</span>
      </span>}
      actions={<>
        <AddToDataset traceId={t.traceId} />
        <button className="btn danger" onClick={async () => { await api(`/traces/${t.traceId}`, { method: 'DELETE' }); nav('/'); }}><Icon.trash /> Delete</button>
      </>}
    >
      <div className="trace-layout">
        <div className="grid" style={{ gap: 18 }}>
          <div className="card card-pad">
            <div className="section-title" style={{ marginTop: 0 }}>Conversation</div>
            <div className="convo">
              {system && <div className="bubble system"><b>System</b> · {systemText(system)}</div>}
              {messages.map((m, i) => <Message key={i} m={m} />)}
              {t.error && <div className="badge red" style={{ alignSelf: 'flex-start' }}>{t.error}</div>}
            </div>
          </div>

          <div className="card card-pad">
            <div className="row">
              <div className="section-title" style={{ margin: 0 }}>Timeline</div>
              <div className="spacer" />
              <span className="faint" style={{ fontSize: 12 }}>Click a step to inspect it</span>
            </div>
            <div className="waterfall" style={{ marginTop: 10 }}>
              {tree.map(({ span, depth }) => (
                <div key={span.spanId} className={`wf-row ${selected === span.spanId ? 'on' : ''}`} onClick={() => setSelected(selected === span.spanId ? null : span.spanId)}>
                  <div className="wf-name" style={{ paddingLeft: depth * 14 }}>{label(span)}</div>
                  <div className="wf-track">
                    <div className={`wf-bar op-${['invoke_agent', 'agent_step', 'chat', 'execute_tool'].includes(span.operation ?? '') ? span.operation : 'other'}`}
                      style={{ left: `${((span.startMs - start) / total) * 100}%`, width: `${((span.endMs - span.startMs) / total) * 100}%`, background: span.status === 2 ? 'var(--red)' : undefined }} />
                  </div>
                  <div className="num muted" style={{ fontSize: 12 }}>{ms(span.endMs - span.startMs)}</div>
                </div>
              ))}
            </div>
            {sel && <SpanPanel span={sel} />}
          </div>
        </div>

        <div className="grid" style={{ gap: 18 }}>
          <div className="card card-pad">
            <dl className="kv">
              <dt>Model</dt><dd>{t.model ?? '—'}</dd>
              <dt>Total time</dt><dd>{ms(t.durationMs)}</dd>
              <dt>Tokens</dt><dd>{num(t.inputTokens)} in · {num(t.outputTokens)} out</dd>
              <dt>Tools</dt><dd>{t.tools.length ? t.tools.join(', ') : '—'}</dd>
              <dt>Steps</dt><dd>{t.spanCount} spans</dd>
              {Object.entries(t.context).filter(([k]) => !k.startsWith('ovra')).map(([k, v]) => (<><dt key={k}>{k}</dt><dd>{short(v)}</dd></>))}
            </dl>
          </div>

          <div className="card card-pad">
            <div className="section-title" style={{ marginTop: 0 }}>Checks</div>
            {t.scores.length ? t.scores.map((s: any) => (
              <div key={s.evaluatorId} className="check">
                <div className={`check-icon ${s.passed ? 'ok' : 'bad'}`}>{s.passed ? '✓' : '✕'}</div>
                <div><div style={{ fontWeight: 600 }}>{s.name}</div><div className="muted" style={{ fontSize: 13 }}>{s.reason}</div></div>
              </div>
            )) : <p className="muted" style={{ margin: 0 }}>No checks ran. <Link to="/evaluators" style={{ color: 'var(--accent)' }}>Add an evaluator</Link> and every new trace is scored.</p>}
          </div>

          {t.expected && (
            <div className="card card-pad">
              <div className="section-title" style={{ marginTop: 0 }}>Expected answer</div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{t.expected}</div>
            </div>
          )}
        </div>
      </div>
    </Page>
  );
}

function label(s: Span) {
  const a = s.attributes;
  if (s.operation === 'execute_tool') return `⚙ ${a['gen_ai.tool.name']}`;
  if (s.operation === 'chat') return `Model · ${a['gen_ai.request.model'] ?? ''}`;
  if (s.operation === 'agent_step') return s.name.replace('step', 'Step');
  if (s.operation === 'invoke_agent') return a['gen_ai.agent.name'] ?? 'Agent';
  return s.name;
}

function Message({ m }: { m: Msg }) {
  const role = m.role === 'user' ? 'user' : m.role === 'system' ? 'system' : 'assistant';
  return (
    <>
      {(m.parts ?? []).map((p, i) => {
        if (p.type === 'text') return (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: role === 'user' ? 'flex-end' : 'flex-start' }}>
            <div className="bubble-role">{role === 'user' ? 'User' : role === 'system' ? 'System' : 'Assistant'}</div>
            <div className={`bubble ${role}`}>{p.content}</div>
          </div>
        );
        if (p.type === 'tool_call') return <div key={i} className="tool-chip">Calls <b>{p.name}</b> <span className="mono muted">{short(p.arguments)}</span></div>;
        if (p.type === 'tool_call_response') return <div key={i} className="tool-chip">Tool result <span className="mono muted">{short(p.response ?? p.result)}</span></div>;
        return null;
      })}
    </>
  );
}

function SpanPanel({ span }: { span: Span }) {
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

function AddToDataset({ traceId }: { traceId: string }) {
  const [open, setOpen] = useState(false);
  const { data } = useData<any[]>(open ? '/datasets' : null);
  const add = async (dsId: string, name: string) => {
    await api(`/datasets/${dsId}/items`, { body: { traceId } });
    setOpen(false);
    toast(`Added to ${name}`);
  };
  const createAndAdd = async () => {
    const name = prompt('Name the new dataset');
    if (!name) return;
    const ds = await api('/datasets', { body: { name } });
    add(ds.id, name);
  };
  return (
    <div style={{ position: 'relative' }}>
      <button className="btn primary" onClick={() => setOpen(!open)}><Icon.plus /> Add to dataset</button>
      {open && (
        <div className="popover">
          {data?.map((d) => <button key={d.id} onClick={() => add(d.id, d.name)}>{d.name} <span className="faint">· {d.items}</span></button>)}
          <button onClick={createAndAdd} style={{ color: 'var(--accent)' }}>+ New dataset…</button>
        </div>
      )}
    </div>
  );
}
