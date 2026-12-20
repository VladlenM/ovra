import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useData } from '@/lib/api-client';
import { ago } from '@/lib/format';
import { Modal, Switch, toast } from '@/components/ui';
import type { Evaluator, Kind, Type } from '../types';

const EXAMPLES = [
  'Did the agent finish the task and end with a clear summary?',
  'Does the answer only use facts from the tool results, without making anything up?',
  'Is the answer written in English?',
  'Does the answer match the expected answer in meaning?',
];

type Preview = { passed: boolean; reason: string; error?: boolean };

/**
 * One shape for both kinds of evaluator:
 * how to judge (an AI judge's yes/no question, or a fixed check) and what to evaluate (incoming traces and/or dataset runs).
 */
export function EvaluatorEditor({ types, initial, onClose, onSaved }: { types: Type[]; initial: Evaluator | null; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<Kind | null>(initial?.kind ?? null);
  const [type, setType] = useState(initial?.type ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [config, setConfig] = useState<Record<string, any>>(initial?.config ?? {});
  const [live, setLive] = useState(initial?.live ?? true);
  const [target, setTarget] = useState(initial?.target ?? '');
  const [datasets, setDatasets] = useState<string[]>(initial?.datasets ?? []);
  const [traceId, setTraceId] = useState('');
  const [sample, setSample] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [trying, setTrying] = useState(false);

  const names = useData<string[]>('/trace-names');
  const allDatasets = useData<{ id: string; name: string; items: number }[]>('/datasets');
  const recent = useData<any[]>('/traces?limit=30&scope=all');
  const judge = useData<{ hasKey: boolean }>('/settings/judge');

  const checks = types.filter((t) => t.kind === 'check');
  const t = types.find((x) => x.type === type);
  const isDecision = kind === 'decision';
  const question = String(config.question ?? '');

  useEffect(() => setPreview(null), [type, config, traceId, sample]);

  // Checks are instant and free, so they preview as you type. The AI judge runs on request (it is a real model call).
  useEffect(() => {
    if (isDecision || !t || (!traceId && !sample)) return;
    const h = setTimeout(() => api<Preview>('/evaluators/preview', { body: { type, config, traceId: traceId || undefined, output: sample } }).then(setPreview), 250);
    return () => clearTimeout(h);
  }, [isDecision, type, config, traceId, sample]);

  const tryJudge = async () => {
    setTrying(true);
    try {
      setPreview(await api<Preview>('/evaluators/preview', { body: { type: 'decision', config, traceId: traceId || undefined, output: sample } }));
    } finally {
      setTrying(false);
    }
  };

  const pick = (k: Kind) => {
    setKind(k);
    setType(k === 'decision' ? 'decision' : '');
    setConfig({});
  };

  const valid = !!t && (!isDecision || question.trim().length > 3) && (live || datasets.length > 0);

  const save = async () => {
    const body = { name: name.trim() || (isDecision ? shortName(question) : t?.label), type, config, live, target, datasets };
    try {
      if (initial) await api(`/evaluators/${initial.id}`, { method: 'PATCH', body });
      else await api('/evaluators', { body });
      toast(initial ? 'Saved. Changes apply to new answers' : 'Evaluator added. It scores every new answer once');
      onSaved();
    } catch (e: any) {
      toast(e.message);
    }
  };

  const remove = async () => {
    if (!initial || !confirm(`Delete “${initial.name}” and its scores?`)) return;
    await api(`/evaluators/${initial.id}`, { method: 'DELETE' });
    onSaved();
  };

  const traceOptions = useMemo(() => (recent.data ?? []).filter((x) => x.status === 'ok' || x.output), [recent.data]);

  return (
    <Modal wide title={initial ? 'Edit evaluator' : 'New evaluator'} subtitle={!kind ? 'How should answers be judged?' : isDecision ? 'An AI judge answers your yes/no question about each answer.' : 'A fixed rule checks each answer. No model calls.'} onClose={onClose}
      footer={<>
        {initial && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={remove}>Delete</button>}
        {!initial && kind && <button className="btn" style={{ marginRight: 'auto' }} onClick={() => (setKind(null), setType(''))}>Back</button>}
        <button className="btn" onClick={onClose}>Cancel</button>
        {kind && <button className="btn primary" disabled={!valid} onClick={save}>{initial ? 'Save' : 'Add evaluator'}</button>}
      </>}>
      {!kind ? (
        <div className="kind-grid">
          <button className="kind-card" onClick={() => pick('decision')}>
            <div className="kind-icon purple">?</div>
            <b>Decision</b>
            <span>Ask a yes/no question, like “Did it answer the question without making things up?”. An AI judge reads the whole trace and answers with a reason.</span>
            <em>Uses your OpenAI key</em>
          </button>
          <button className="kind-card" onClick={() => pick('check')}>
            <div className="kind-icon green">✓</div>
            <b>Output check</b>
            <span>A fixed rule: contains a phrase, valid JSON, length, a tool was called, response time, token budget, matches the expected answer.</span>
            <em>Instant and free</em>
          </button>
        </div>
      ) : (
        <div className="ev-grid">
          <div>
            {isDecision ? (
              <div className="field">
                <label className="label">Question for the judge</label>
                <textarea className="textarea" rows={3} autoFocus placeholder={EXAMPLES[0]} value={question} onChange={(e) => setConfig({ ...config, question: e.target.value })} />
                {!question && (
                  <div className="chips">{EXAMPLES.map((x) => <button key={x} className="chip-btn" onClick={() => setConfig({ ...config, question: x })}>{x}</button>)}</div>
                )}
                <div className="hint">Write it so that “yes” means a good answer. The judge sees the instructions, the conversation, every tool call and result, the final answer, and on dataset runs the expected answer.</div>
                {judge.data && !judge.data.hasKey && <div className="note">Add your OpenAI key in <Link to="/settings#judge">Settings</Link> first. Until then, answers wait and are judged once the key is there.</div>}
              </div>
            ) : (
              <>
                <div className="field">
                  <label className="label">Rule</label>
                  <select className="select" value={type} onChange={(e) => (setType(e.target.value), setConfig({}))}>
                    <option value="" disabled>Choose a rule</option>
                    {checks.map((c) => <option key={c.type} value={c.type}>{c.label}</option>)}
                  </select>
                  {t && <div className="hint">{t.description}{t.needsExpected ? ' Needs an expected answer, so it runs on dataset runs.' : ''}</div>}
                </div>
                {t?.fields.map((f) => (
                  <div className="field" key={f.key}>
                    {f.type === 'boolean' ? (
                      <label className="row" style={{ cursor: 'pointer' }}>
                        <Switch on={!!config[f.key]} onChange={(v) => setConfig({ ...config, [f.key]: v })} /> {f.label}
                      </label>
                    ) : (
                      <>
                        <label className="label">{f.label}</label>
                        <input className={`input ${f.key === 'pattern' ? 'mono' : ''}`} type={f.type === 'number' ? 'number' : 'text'} placeholder={f.placeholder}
                          value={config[f.key] ?? ''} onChange={(e) => setConfig({ ...config, [f.key]: f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value })} />
                      </>
                    )}
                  </div>
                ))}
              </>
            )}

            <div className="field">
              <label className="label">Name</label>
              <input className="input" placeholder={isDecision ? shortName(question) || 'e.g. Finished the job' : t?.label} value={name} onChange={(e) => setName(e.target.value)} />
            </div>

            <div className="label" style={{ marginTop: 18 }}>Evaluate</div>
            <div className="targets">
              <label className={`target ${live ? 'on' : ''}`}>
                <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
                <div>
                  <b>Incoming traces</b>
                  <span>Every new trace from your app</span>
                  {live && (
                    <select className="select sm" value={target} onClick={(e) => e.preventDefault()} onChange={(e) => setTarget(e.target.value)}>
                      <option value="">from all agents</option>
                      {names.data?.map((n) => <option key={n} value={n}>only {n}</option>)}
                    </select>
                  )}
                </div>
              </label>
              <div className={`target ${datasets.length ? 'on' : ''}`}>
                <div style={{ width: '100%' }}>
                  <b>Dataset runs</b>
                  <span>Experiment runs of these datasets</span>
                  <div className="ds-list">
                    {allDatasets.data?.length ? allDatasets.data.map((d) => (
                      <label key={d.id} className={`ds-pill ${datasets.includes(d.id) ? 'on' : ''}`}>
                        <input type="checkbox" checked={datasets.includes(d.id)} onChange={(e) => setDatasets(e.target.checked ? [...datasets, d.id] : datasets.filter((x) => x !== d.id))} />
                        {d.name}
                      </label>
                    )) : <span className="faint" style={{ fontSize: 12.5 }}>No datasets yet</span>}
                  </div>
                </div>
              </div>
            </div>
            <div className="hint">{live || datasets.length ? 'Each answer is scored once, from now on. Earlier answers: “Score past” in the list.' : 'Pick at least one: incoming traces or a dataset.'}</div>
          </div>

          <div className="card card-pad try-card">
            <div className="label">Try it</div>
            <select className="select" value={traceId} onChange={(e) => setTraceId(e.target.value)}>
              <option value="">{isDecision ? 'Pick a recent trace' : 'Pick a recent trace, or paste text below'}</option>
              {traceOptions.map((x) => <option key={x.traceId} value={x.traceId}>{x.name} · {ago(x.startedAt)}{x.runId ? ' · run' : ''}</option>)}
            </select>
            {!traceId && <textarea className="textarea" style={{ marginTop: 8 }} placeholder="…or paste a sample answer" value={sample} onChange={(e) => setSample(e.target.value)} />}
            {isDecision && (
              <button className="btn" style={{ marginTop: 10 }} disabled={trying || question.trim().length < 4 || (!traceId && !sample) || !judge.data?.hasKey} onClick={tryJudge}>
                {trying ? 'The judge is reading…' : 'Ask the judge'}
              </button>
            )}
            <div style={{ marginTop: 12, minHeight: 28 }}>
              {preview ? (
                <div className="check" style={{ border: 0, padding: 0 }}>
                  <div className={`check-icon ${preview.error ? 'error' : preview.passed ? 'ok' : 'bad'}`}>{preview.error ? '!' : preview.passed ? '✓' : '✕'}</div>
                  <div><b>{preview.error ? 'Could not judge' : preview.passed ? (isDecision ? 'Yes · passes' : 'Passes') : (isDecision ? 'No · fails' : 'Fails')}</b><div className="muted" style={{ fontSize: 13 }}>{preview.reason}</div></div>
                </div>
              ) : (
                <span className="faint" style={{ fontSize: 13 }}>{isDecision ? 'Nothing is saved. One model call per try.' : 'The result shows here.'}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** "Did the agent finish the task…?" → "Did the agent finish the task" */
function shortName(q: string) {
  const s = q.trim().replace(/\?$/, '');
  return s.length > 48 ? `${s.slice(0, 46).trimEnd()}…` : s;
}
