import { useEffect, useState } from 'react';
import { api, useData } from '@/lib/api-client';
import { Modal, Switch, toast } from '@/components/ui';
import type { Evaluator, Type } from '../types';

export function EvaluatorEditor({ types, initial, onClose, onSaved }: { types: Type[]; initial: Evaluator | null; onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState(initial?.type ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [config, setConfig] = useState<Record<string, any>>(initial?.config ?? {});
  const [target, setTarget] = useState(initial?.target ?? '');
  const [live, setLive] = useState(initial?.live ?? true);
  const [sample, setSample] = useState('');
  const [expected, setExpected] = useState('');
  const [preview, setPreview] = useState<{ passed: boolean; reason: string } | null>(null);
  const names = useData<string[]>('/trace-names');
  const t = types.find((x) => x.type === type);

  useEffect(() => {
    if (!t || !sample) return setPreview(null);
    const h = setTimeout(() => api('/evaluators/preview', { body: { type, config, output: sample, expected } }).then(setPreview), 250);
    return () => clearTimeout(h);
  }, [type, config, sample, expected]);

  useEffect(() => {
    if (t?.needsExpected && !initial) setLive(false);
  }, [type]);

  const save = async () => {
    const body = { name: name || t?.label, type, config, target, live };
    if (initial) await api(`/evaluators/${initial.id}`, { method: 'PATCH', body });
    else await api('/evaluators', { body });
    toast(initial ? 'Evaluator updated, scores refreshed' : 'Evaluator added, recent traces scored');
    onSaved();
  };

  const remove = async () => {
    if (!initial || !confirm(`Delete “${initial.name}” and its scores?`)) return;
    await api(`/evaluators/${initial.id}`, { method: 'DELETE' });
    onSaved();
  };

  return (
    <Modal wide title={initial ? 'Edit evaluator' : 'New evaluator'} subtitle={t ? t.description : 'What should every good answer do?'} onClose={onClose}
      footer={<>
        {initial && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={remove}>Delete</button>}
        {!initial && t && <button className="btn" style={{ marginRight: 'auto' }} onClick={() => setType('')}>Back</button>}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!t} onClick={save}>{initial ? 'Save' : 'Add evaluator'}</button>
      </>}>
      {!t ? (
        <div className="type-grid">
          {types.map((x) => (
            <button key={x.type} className="type-card" onClick={() => (setType(x.type), setConfig({}))}>
              <b>{x.label}</b>
              <span>{x.description}</span>
              {x.needsExpected && <div style={{ marginTop: 6 }}><span className="badge blue">uses datasets</span></div>}
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-2" style={{ gap: 22, alignItems: 'start' }}>
          <div>
            <div className="field">
              <label className="label">Name</label>
              <input className="input" placeholder={t.label} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            {t.fields.map((f) => (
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
            <div className="field">
              <label className="label">Applies to</label>
              <select className="select" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">All agents</option>
                {names.data?.map((n) => <option key={n}>{n}</option>)}
              </select>
            </div>
            <label className="row" style={{ cursor: t.needsExpected ? 'default' : 'pointer' }}>
              <Switch on={live} onChange={(v) => !t.needsExpected && setLive(v)} label="Score live traffic" />
              <span>Score live traffic too</span>
            </label>
            <div className="hint">{t.needsExpected ? 'Needs an expected answer, so it only runs in experiments.' : 'Off = only experiment runs are scored.'}</div>
          </div>

          <div className="card card-pad" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
            <div className="label">Try it</div>
            <textarea className="textarea" placeholder="Paste a sample answer" value={sample} onChange={(e) => setSample(e.target.value)} />
            {t.needsExpected && <textarea className="textarea" style={{ marginTop: 8 }} placeholder="Expected answer" value={expected} onChange={(e) => setExpected(e.target.value)} />}
            <div style={{ marginTop: 12, minHeight: 28 }}>
              {preview ? (
                <div className="check" style={{ border: 0, padding: 0 }}>
                  <div className={`check-icon ${preview.passed ? 'ok' : 'bad'}`}>{preview.passed ? '✓' : '✕'}</div>
                  <div><b>{preview.passed ? 'Passes' : 'Fails'}</b><div className="muted" style={{ fontSize: 13 }}>{preview.reason}</div></div>
                </div>
              ) : <span className="faint" style={{ fontSize: 13 }}>{['latency', 'tokens', 'tool_used'].includes(type) ? 'This one checks timing or tools, so try it on real traces.' : 'The result shows here as you type.'}</span>}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

