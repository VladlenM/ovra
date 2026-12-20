import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Switch } from '@/components/ui';
import type { FieldType, ItemTool, SchemaField } from '../types';
import { JsonBox } from './JsonBox';
import { FieldsEditor } from './schema/FieldsEditor';
import { ValueForm } from './ValueForm';

/**
 * The tools of one dataset row: what the model can call in a prompt run, and what each call returns.
 * Rows added from a trace come filled in with the agent's real tools and answers.
 */
export function ToolsEditor({ tools, types, onChange }: { tools: ItemTool[]; types: FieldType[]; onChange: (t: ItemTool[]) => void }) {
  const [open, setOpen] = useState<number | null>(tools.length === 1 ? 0 : null);
  const set = (i: number, t: ItemTool) => onChange(tools.map((x, j) => (j === i ? t : x)));
  const add = () => {
    onChange([...tools, { name: '', description: '', input: [], output: [], mock: true, calls: [{ input: null, output: null }] }]);
    setOpen(tools.length);
  };

  return (
    <div className="tools">
      <p className="muted tools-intro">
        In a <b>prompt</b> run the model gets these tools and Ovra answers its calls with the answers below, so you can change the prompt and see
        how the agent behaves without running your code. Rows added from a trace come with the agent’s real tools and answers.
      </p>
      {tools.map((t, i) => (
        <div key={i} className={`tool-card ${open === i ? 'open' : ''}`}>
          <div className="tool-head" onClick={() => setOpen(open === i ? null : i)}>
            <svg className="chev" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 6l6 6-6 6" /></svg>
            <span className="mono tool-name">{t.name || 'newTool'}</span>
            <span className="faint tool-sum">{summary(t)}</span>
            <div className="spacer" />
            <button className="btn ghost sm quiet" aria-label="Remove tool" title="Remove tool" onClick={(e) => (e.stopPropagation(), onChange(tools.filter((_, j) => j !== i)))}><Icon.trash /></button>
          </div>
          {open === i && <ToolBody tool={t} types={types} onChange={(x) => set(i, x)} />}
        </div>
      ))}
      <button className="btn sm" onClick={add}><Icon.plus /> Add tool</button>
    </div>
  );
}

function ToolBody({ tool, types, onChange }: { tool: ItemTool; types: FieldType[]; onChange: (t: ItemTool) => void }) {
  const t = tool;
  const setCall = (i: number, c: Partial<ItemTool['calls'][number]>) => onChange({ ...t, calls: t.calls.map((x, j) => (j === i ? { ...x, ...c } : x)) });
  return (
    <div className="tool-body">
      <div className="tool-grid">
        <div className="field">
          <label className="label">Name, exactly as in your code</label>
          <input className="input mono" placeholder="searchOrders" value={t.name} onChange={(e) => onChange({ ...t, name: e.target.value.replace(/[^A-Za-z0-9_-]/g, '') })} />
        </div>
        <div className="field">
          <label className="label">Description (the model reads it to decide when to call)</label>
          <textarea className="textarea" rows={2} placeholder="Looks up an order by its number." value={t.description} onChange={(e) => onChange({ ...t, description: e.target.value })} />
        </div>
      </div>

      <div className="tool-grid">
        <div>
          <div className="label">Input schema</div>
          <FieldsEditor types={types} fields={t.input} onChange={(input) => onChange({ ...t, input })} emptyText="No input: the tool takes no arguments." />
        </div>
        <div>
          <div className="label">Output schema <span className="faint">(optional)</span></div>
          <FieldsEditor types={types} fields={t.output} onChange={(output) => onChange({ ...t, output })} emptyText="No schema: an answer can be any JSON or text." />
        </div>
      </div>

      <div className="mock-head">
        <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
          <Switch on={t.mock} onChange={(mock) => onChange({ ...t, mock })} label="Mock answers" />
          <b>Mock answers</b>
        </label>
        <span className="muted" style={{ fontSize: 12.5 }}>{t.mock ? 'Ovra returns these when the model calls the tool.' : 'Off: the model sees the tool, but calls get “no answer”.'}</span>
      </div>

      {t.mock && (
        <div className="calls">
          {t.calls.map((c, i) => (
            <div key={i} className="call">
              <div className="call-head">
                <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={c.input !== null} onChange={(e) => setCall(i, { input: e.target.checked ? {} : null })} />
                  <span>Only when the input is…</span>
                </label>
                {c.input === null && <span className="faint" style={{ fontSize: 12.5, marginLeft: 8 }}>Off: answers any input</span>}
                <div className="spacer" />
                <button className="btn ghost sm quiet" aria-label="Remove answer" title="Remove answer" onClick={() => onChange({ ...t, calls: t.calls.filter((_, j) => j !== i) })}><Icon.trash /></button>
              </div>
              {c.input !== null && (
                t.input.length
                  ? <ValueForm fields={t.input} types={types} value={JSON.stringify(c.input)} onSave={(json) => setCall(i, { input: JSON.parse(json) })} />
                  : <JsonBox value={c.input} rows={2} onChange={(v) => setCall(i, { input: v && typeof v === 'object' ? (v as any) : {} })} placeholder='{"orderId": "A-1"}' />
              )}
              <div className="label" style={{ marginTop: 10 }}>Returns</div>
              {t.output.length
                ? <ValueForm fields={t.output} types={types} value={JSON.stringify(c.output ?? {})} onSave={(json) => setCall(i, { output: JSON.parse(json) })} />
                : <JsonBox value={c.output} onChange={(v) => setCall(i, { output: v })} placeholder='{"status": "shipped"}  or plain text' />}
            </div>
          ))}
          <button className="btn ghost sm add-nested" onClick={() => onChange({ ...t, calls: [...t.calls, { input: t.calls.length ? {} : null, output: null }] })}>
            <Icon.plus /> Add answer
          </button>
          {t.calls.length > 1 && <div className="hint">Ovra uses the answer whose input matches the call exactly; otherwise the one “for any input”; otherwise the model is told there is no answer.</div>}
        </div>
      )}
    </div>
  );
}

function summary(t: ItemTool) {
  const args = t.input.map((f: SchemaField) => f.name).join(', ');
  const answers = t.mock ? `${t.calls.length} ${t.calls.length === 1 ? 'answer' : 'answers'}` : 'mocks off';
  return `(${args}) · ${answers}`;
}
