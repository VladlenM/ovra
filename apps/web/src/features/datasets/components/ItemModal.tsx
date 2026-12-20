import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api-client';
import { Modal, Segmented, toast } from '@/components/ui';
import { Icon } from '@/components/icons';
import type { FieldType, Item, ItemTool, SchemaField } from '../types';
import { ToolsEditor } from './ToolsEditor';
import { ValueForm } from './ValueForm';

type Tab = 'content' | 'tools' | 'settings';

/** One dataset row, opened: what goes in, what a good answer is, the tools it knows, and its notes. */
export function ItemModal({ item, index, total, types, inSchema, outSchema, onClose, onSaved, onMove }: {
  item: Item; index: number; total: number; types: FieldType[]; inSchema: SchemaField[]; outSchema: SchemaField[];
  onClose: () => void; onSaved: () => void; onMove: (delta: number) => void;
}) {
  const [tab, setTab] = useState<Tab>('content');
  const [input, setInput] = useState(item.input);
  const [expected, setExpected] = useState(item.expected);
  const [notes, setNotes] = useState(item.notes);
  const [tools, setTools] = useState<ItemTool[]>(item.tools ?? []);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setInput(item.input);
    setExpected(item.expected);
    setNotes(item.notes);
    setTools(item.tools ?? []);
  }, [item.id]);

  const dirty = input !== item.input || expected !== item.expected || notes !== item.notes || JSON.stringify(tools) !== JSON.stringify(item.tools ?? []);

  const save = async (then?: () => void) => {
    setBusy(true);
    try {
      await api(`/items/${item.id}`, { method: 'PATCH', body: { input, expected, notes, tools } });
      toast('Row saved');
      onSaved();
      then?.();
    } catch (e: any) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  const move = (delta: number) => {
    if (dirty && !confirm('Discard the changes to this row?')) return;
    onMove(delta);
  };
  const remove = async () => {
    if (!confirm('Delete this row?')) return;
    await api(`/items/${item.id}`, { method: 'DELETE' });
    onSaved();
    onClose();
  };

  const field = (fields: SchemaField[], value: string, set: (v: string) => void, placeholder: string) =>
    fields.length ? <ValueForm fields={fields} types={types} value={value} onSave={set} /> : <textarea className="textarea" rows={value.length > 400 ? 12 : 5} placeholder={placeholder} value={value} onChange={(e) => set(e.target.value)} />;

  return (
    <Modal wide title={`Row ${index + 1} of ${total}`} onClose={() => (!dirty || confirm('Discard the changes to this row?')) && onClose()}
      aside={<>
        <button className="btn icon-btn" disabled={index === 0} onClick={() => move(-1)} aria-label="Previous row" title="Previous row"><Icon.chevronLeft /></button>
        <button className="btn icon-btn" disabled={index === total - 1} onClick={() => move(1)} aria-label="Next row" title="Next row"><Icon.chevronRight /></button>
      </>}
      footer={<>
        <button className="btn" onClick={onClose}>{dirty ? 'Cancel' : 'Close'}</button>
        <button className="btn primary" disabled={!dirty || busy} onClick={() => save()}>Save</button>
      </>}>
      <Segmented value={tab} onChange={setTab} options={[
        ['content', 'Content'],
        ['tools', tools.length ? `Tools · ${tools.length}` : 'Tools'],
        ['settings', 'Settings'],
      ]} />

      <div className="item-tab">
        {tab === 'content' && (
          <>
            <div className="field">
              <label className="label">Input</label>
              {field(inSchema, input, setInput, 'What the app receives')}
            </div>
            <div className="field">
              <label className="label">Expected answer</label>
              {field(outSchema, expected, setExpected, 'What a good answer says (optional)')}
            </div>
            {!!item.errors.length && <ul className="row-errors">{item.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          </>
        )}
        {tab === 'tools' && <ToolsEditor tools={tools} types={types} onChange={setTools} />}
        {tab === 'settings' && (
          <>
            <div className="field">
              <label className="label">Notes</label>
              <textarea className="textarea" rows={3} placeholder="Why this row matters, what went wrong once…" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <div className="field">
              <label className="label">Source</label>
              <div className="muted" style={{ fontSize: 13.5 }}>
                {item.sourceTraceId ? <>Added from a <Link to={`/traces/${item.sourceTraceId}`}>trace</Link>: input, answer and tools came from it.</> : 'Added by hand or imported.'}
              </div>
            </div>
            <button className="btn danger" onClick={remove}>Delete row</button>
          </>
        )}
      </div>
    </Modal>
  );
}
