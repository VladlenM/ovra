import { useEffect, useState } from 'react';
import { Icon, Modal, Page, PassBar, Switch, api, toast, useData } from '../ui';

type Field = { key: string; label: string; type: 'text' | 'number' | 'boolean'; placeholder?: string };
type Type = { type: string; label: string; description: string; needsExpected: boolean; fields: Field[] };
type Evaluator = { id: string; name: string; type: string; config: Record<string, any>; target: string; live: boolean; enabled: boolean; scored: number; passed: number };

export function Evaluators() {
  const list = useData<Evaluator[]>('/evaluators', 5000);
  const types = useData<Type[]>('/evaluator-types');
  const [editing, setEditing] = useState<Evaluator | 'new' | null>(null);
  const typeOf = (t: string) => types.data?.find((x) => x.type === t);

  const patch = async (e: Evaluator, body: Partial<Evaluator>) => {
    await api(`/evaluators/${e.id}`, { method: 'PATCH', body });
    list.reload();
  };

  return (
    <Page
      title="Evaluators"
      subtitle="Simple checks that score every answer. They run on live traffic and on experiment runs, with no extra model calls."
      actions={<button className="btn primary" onClick={() => setEditing('new')}><Icon.plus /> New evaluator</button>}
    >
      {list.data && !list.data.length ? (
        <div className="card empty">
          <Icon.evaluators />
          <h3>No evaluators yet</h3>
          <p>Start with one rule you already check by hand, like “never says As an AI” or “answers in under 3 seconds”.</p>
          <button className="btn primary" style={{ marginTop: 10 }} onClick={() => setEditing('new')}>Add an evaluator</button>
        </div>
      ) : (
        <div className="card" style={{ overflow: 'hidden' }}>
          <table className="table">
            <thead><tr><th>Evaluator</th><th>Applies to</th><th style={{ width: '24%' }}>Pass rate</th><th style={{ width: 70 }}>On</th><th style={{ width: 80 }} /></tr></thead>
            <tbody>
              {list.data?.map((e) => (
                <tr key={e.id} style={{ opacity: e.enabled ? 1 : 0.5 }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{e.name}</div>
                    <div className="muted" style={{ fontSize: 13 }}>{typeOf(e.type)?.label}{summary(e)}</div>
                  </td>
                  <td>
                    <div>{e.target || 'All agents'}</div>
                    <div className="faint" style={{ fontSize: 12 }}>{e.live ? 'Live traffic + runs' : 'Experiment runs only'}</div>
                  </td>
                  <td>{e.scored ? <><PassBar passed={e.passed} total={e.scored} /><div className="faint" style={{ fontSize: 12, marginTop: 3 }}>{e.scored} scored</div></> : <span className="faint">Not run yet</span>}</td>
                  <td><Switch on={e.enabled} label="Enabled" onChange={(v) => patch(e, { enabled: v })} /></td>
                  <td><button className="btn sm" onClick={() => setEditing(e)}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && types.data && <Editor types={types.data} initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), list.reload())} />}
    </Page>
  );
}

const UNITS: Record<string, string> = { ms: ' ms', max: '', min: '' };
function summary(e: Evaluator) {
  const v = Object.entries(e.config).filter(([, x]) => x !== '' && x != null && x !== false)
    .map(([k, x]) => (x === true ? '' : e.type === 'tokens' ? `${x} tokens` : e.type === 'length' ? `${k} ${x} chars` : `${x}${UNITS[k] ?? ''}`)).filter(Boolean);
  return v.length ? ` · ${v.join(' · ')}` : '';
}

function Editor({ types, initial, onClose, onSaved }: { types: Type[]; initial: Evaluator | null; onClose: () => void; onSaved: () => void }) {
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
