import { Fragment, useEffect, useMemo, useState } from 'react';
import { AddToDatasetButton } from '../components/AddToDatasetButton';
import { Message } from '../components/Message';
import { SpanPanel } from '../components/SpanPanel';
import { Span, label, parse, short, systemText } from '../lib/genai';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useData } from '@/lib/api-client';
import { ms, num } from '@/lib/format';
import { Icon } from '@/components/icons';
import { Page, ScoreList } from '@/components/ui';


export function TraceDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const { data: t } = useData<any>(`/traces/${id}`, busy ? 2500 : undefined);
  // While an AI judge is still working on this trace, refresh until its verdict is in.
  useEffect(() => setBusy(!!t?.scores?.some((s: any) => s.status === 'pending')), [t]);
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
      crumb={<Link className="crumb" to={t.runId ? `/runs/${t.runId}` : '/traces'}><Icon.back size={14} /> {t.runId ? 'Experiment run' : 'Traces'}</Link>}
      title={t.name}
      subtitle={<span className="row" style={{ gap: 8 }}>
        {t.status === 'error' ? <span className="badge red">Error</span> : <span className="badge green">Completed</span>}
        <span>{new Date(t.startedAt).toLocaleString()}</span>
      </span>}
      actions={<>
        <AddToDatasetButton traceId={t.traceId} />
        <button className="btn ghost danger icon-btn" aria-label="Delete trace" title="Delete trace" onClick={async () => { if (!confirm('Delete this trace and its scores?')) return; await api(`/traces/${t.traceId}`, { method: 'DELETE' }); nav('/traces'); }}><Icon.trash /></button>
      </>}
    >
      <div className="trace-layout">
        <div className="grid" style={{ gap: 18 }}>
          <div className="card card-pad">
            <div className="section-title" style={{ marginTop: 0 }}>Conversation</div>
            <div className="convo">
              {system && <SystemPrompt text={systemText(system)} />}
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
              {Object.entries(t.context).filter(([k]) => !k.startsWith('ovra')).map(([k, v]) => (<Fragment key={k}><dt>{k}</dt><dd>{short(v)}</dd></Fragment>))}
            </dl>
          </div>

          <div className="card card-pad">
            <div className="section-title" style={{ marginTop: 0 }}>Checks</div>
            {t.scores.length ? <ScoreList scores={t.scores} /> : <p className="muted" style={{ margin: 0 }}>No checks ran. <Link to="/evaluators" style={{ color: 'var(--accent)' }}>Add an evaluator</Link> and every new trace is scored.</p>}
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


/** Long instructions fold to a few lines, so the conversation itself is what you see first. */
function SystemPrompt({ text }: { text: string }) {
  const long = text.split('\n').length > 6 || text.length > 600;
  const [open, setOpen] = useState(!long);
  return (
    <div className="bubble system">
      <div className="bubble-role" style={{ margin: '0 0 4px' }}>System</div>
      <div className={open ? '' : 'fold'}>{text}</div>
      {long && <button className="link-btn fold-toggle" onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Show all'}</button>}
    </div>
  );
}
