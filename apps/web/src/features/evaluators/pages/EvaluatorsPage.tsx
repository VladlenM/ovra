import { useState } from 'react';
import { EvaluatorEditor } from '../components/EvaluatorEditor';
import type { Evaluator, Type } from '../types';
import { api, useData } from '@/lib/api-client';
import { Icon } from '@/components/icons';
import { Modal, Page, PassBar, Switch, toast } from '@/components/ui';


export function EvaluatorsPage() {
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

