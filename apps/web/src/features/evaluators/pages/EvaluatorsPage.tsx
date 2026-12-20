import { useState } from 'react';
import { EvaluatorEditor } from '../components/EvaluatorEditor';
import type { Evaluator, Type } from '../types';
import { api, useData } from '@/lib/api-client';
import { Icon } from '@/components/icons';
import { Page, PassBar, Switch, toast } from '@/components/ui';

export function EvaluatorsPage() {
  const list = useData<Evaluator[]>('/evaluators', 4000);
  const types = useData<Type[]>('/evaluator-types');
  const datasets = useData<{ id: string; name: string }[]>('/datasets');
  const [editing, setEditing] = useState<Evaluator | 'new' | null>(null);
  const typeOf = (t: string) => types.data?.find((x) => x.type === t);
  const dsName = (id: string) => datasets.data?.find((d) => d.id === id)?.name ?? 'deleted dataset';

  const patch = async (e: Evaluator, body: Partial<Evaluator>) => {
    await api(`/evaluators/${e.id}`, { method: 'PATCH', body });
    list.reload();
  };
  const scorePast = async (e: Evaluator) => {
    const r = await api<{ scored: number }>(`/evaluators/${e.id}/score-past`, { body: {} });
    toast(r.scored ? `${r.scored} earlier ${r.scored === 1 ? 'answer' : 'answers'} queued` : 'Nothing new to score');
    list.reload();
  };
  const retry = async (e: Evaluator) => {
    const r = await api<{ retried: number }>(`/evaluators/${e.id}/retry`, { body: {} });
    toast(r.retried ? `Trying ${r.retried} again` : 'Add your OpenAI key in Settings first');
    list.reload();
  };

  return (
    <Page
      title="Evaluators"
      subtitle="Score every answer once: with an AI judge’s yes/no decision, or with a fixed output check."
      actions={<button className="btn primary" onClick={() => setEditing('new')}><Icon.plus /> New evaluator</button>}
    >
      {list.data && !list.data.length ? (
        <div className="card empty">
          <Icon.evaluators />
          <h3>No evaluators yet</h3>
          <p>Start with one question you ask yourself when reading answers, like “Did it actually finish the task?”, or one rule, like “calls the search tool”.</p>
          <button className="btn primary" style={{ marginTop: 10 }} onClick={() => setEditing('new')}>Add an evaluator</button>
        </div>
      ) : (
        <div className="card" style={{ overflow: 'hidden' }}>
          <table className="table">
            <thead><tr><th>Evaluator</th><th style={{ width: 240 }}>Evaluates</th><th style={{ width: 190 }}>Results</th><th style={{ width: 64 }}>On</th><th style={{ width: 160 }} /></tr></thead>
            <tbody>
              {list.data?.map((e) => (
                <tr key={e.id} style={{ opacity: e.enabled ? 1 : 0.5 }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{e.name} <span className={`tag ${e.kind === 'check' ? 'green' : ''}`}>{e.kind === 'decision' ? 'AI judge' : 'Check'}</span></div>
                    <div className="muted ev-summary">{e.kind === 'decision' ? `“${e.config.question}”` : `${typeOf(e.type)?.label ?? e.type}${summary(e)}`}</div>
                  </td>
                  <td className="ev-targets">
                    {e.live && <div className="ev-target"><span className="ev-target-kind">Live</span><span className="clip-1">{e.target || 'all agents'}</span></div>}
                    {e.datasets.map((id) => <div key={id} className="ev-target"><span className="ev-target-kind">Dataset</span><span className="clip-1">{dsName(id)}</span></div>)}
                    {!e.live && !e.datasets.length && <span className="faint">Nothing selected</span>}
                  </td>
                  <td>
                    {e.scored ? <><PassBar passed={e.passed} total={e.scored} /><div className="faint" style={{ fontSize: 12, marginTop: 3 }}>{e.passed}/{e.scored} passed</div></> : <span className="faint">No answers yet</span>}
                    {!!e.pending && <div className="ev-state"><span className="spin" /> {e.pending} being judged</div>}
                    {!!e.waiting && <div className="ev-state">{e.waiting} waiting for the OpenAI key</div>}
                    {!!e.failed && <div className="ev-state bad">{e.failed} failed · <button className="link-btn" onClick={() => retry(e)}>Retry</button></div>}
                  </td>
                  <td><Switch on={e.enabled} label="Enabled" onChange={(v) => patch(e, { enabled: v })} /></td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button className="btn sm ghost" title="Score earlier answers this evaluator hasn’t scored yet" onClick={() => scorePast(e)}>Score past</button>
                    <button className="btn sm" onClick={() => setEditing(e)}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && types.data && <EvaluatorEditor types={types.data} initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), list.reload())} />}
    </Page>
  );
}

const UNITS: Record<string, string> = { ms: ' ms', max: '', min: '' };
function summary(e: Evaluator) {
  const v = Object.entries(e.config).filter(([, x]) => x !== '' && x != null && x !== false)
    .map(([k, x]) => (x === true ? '' : e.type === 'tokens' ? `${x} tokens` : e.type === 'length' ? `${k} ${x} chars` : `${x}${UNITS[k] ?? ''}`)).filter(Boolean);
  return v.length ? ` · ${v.join(' · ')}` : '';
}
