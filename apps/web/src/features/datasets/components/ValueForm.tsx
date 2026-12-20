import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { blankValue } from '../lib/schema';
import type { FieldType, SchemaField, SchemaNode } from '../types';

type Change = (value: unknown, commit?: boolean) => void;
type Ctx = { types: FieldType[] };

/** Edits one row value as a form that follows the dataset schema, nested objects and lists included. */
export function ValueForm({ fields, types, value, onSave }: { fields: SchemaField[]; types: FieldType[]; value: string; onSave: (json: string) => void }) {
  const parse = () => {
    try {
      const v = JSON.parse(value || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  };
  const [obj, setObj] = useState<Record<string, unknown>>(parse);
  const latest = useRef(obj);
  // Values this form saved itself. A reload that brings one of them back (even an older one,
  // arriving late) is an echo, not news, and must not overwrite what is being typed now.
  const sent = useRef(new Set<string>([value]));
  useEffect(() => {
    if (sent.current.has(value)) return;
    const v = parse();
    latest.current = v;
    setObj(v);
  }, [value]);

  const commit = () => {
    const json = JSON.stringify(latest.current);
    if (sent.current.has(json) && json === lastSent.current) return;
    lastSent.current = json;
    sent.current.add(json);
    onSave(json);
  };
  const lastSent = useRef(value);
  const change: Change = (v, now) => {
    latest.current = v as Record<string, unknown>;
    setObj(latest.current);
    if (now) commit();
  };

  return (
    <div className="value-form" onBlur={commit}>
      <ObjectEditor fields={fields} value={obj} onChange={change} ctx={{ types }} />
    </div>
  );
}

function ObjectEditor({ fields, value, onChange, ctx }: { fields: SchemaField[]; value: unknown; onChange: Change; ctx: Ctx }) {
  const obj = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const set = (k: string, v: unknown, now?: boolean) => {
    const next = { ...obj };
    if (v === undefined || v === '') delete next[k];
    else next[k] = v;
    onChange(next, now);
  };
  return (
    <>
      {fields.map((f) => {
        const block = f.type === 'object' || (f.type === 'array' && !simpleList(f.of));
        return (
          <div key={f.name} className={`vf-row ${block ? 'block' : ''}`}>
            <span className="vf-name">{f.name}{!f.optional && <i>*</i>}</span>
            <ValueEditor node={f} value={obj[f.name]} onChange={(v, now) => set(f.name, v, now)} ctx={ctx} />
          </div>
        );
      })}
    </>
  );
}

/** Lists of plain values are typed as "a, b, c"; lists of objects or lists get one editor per item. */
const LIST_INLINE = ['string', 'number', 'integer', 'email', 'url', 'uuid', 'date', 'datetime', 'enum'];
const simpleList = (of?: SchemaNode) => LIST_INLINE.includes(of?.type ?? 'string');
const isNum = (t: string) => t === 'number' || t === 'integer';

function ValueEditor({ node, value, onChange, ctx }: { node: SchemaNode; value: unknown; onChange: Change; ctx: Ctx }) {
  const t = ctx.types.find((x) => x.type === node.type);
  const v = value as any;
  switch (node.type) {
    case 'object':
      return <div className="vf-nested"><ObjectEditor fields={node.fields ?? []} value={value} onChange={onChange} ctx={ctx} /></div>;
    case 'array': {
      const of = node.of ?? { type: 'string' };
      const list: unknown[] = Array.isArray(value) ? value : [];
      if (simpleList(of)) {
        return (
          <input
            key={JSON.stringify(list)}
            className="input sm"
            placeholder={of.type === 'enum' ? (of.options ?? []).join(', ') : 'a, b, c'}
            defaultValue={list.join(', ')}
            onBlur={(e) => {
              const parts = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
              onChange(isNum(of.type) ? parts.map(Number) : parts);
            }}
          />
        );
      }
      const setItem = (i: number, item: unknown, now?: boolean) => onChange(list.map((x, j) => (j === i ? item : x)), now);
      return (
        <div className="vf-nested">
          {list.map((item, i) => (
            <div key={i} className="vf-item">
              <div className="vf-item-head">
                <span>Item {i + 1}</span>
                <button className="btn ghost sm quiet" aria-label="Remove item" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange(list.filter((_, j) => j !== i), true)}><Icon.trash /></button>
              </div>
              <ValueEditor node={of} value={item} onChange={(x, now) => setItem(i, x, now)} ctx={ctx} />
            </div>
          ))}
          <button className="btn ghost sm add-nested" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange([...list, blankValue(of) ?? null], true)}>
            <Icon.plus /> Add item
          </button>
        </div>
      );
    }
    case 'boolean':
      return (
        <select className="select sm" value={v === true ? 'true' : v === false ? 'false' : ''} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value === 'true', true)}>
          <option value="">—</option><option value="true">Yes</option><option value="false">No</option>
        </select>
      );
    case 'enum':
      return (
        <select className="select sm" value={v ?? ''} onChange={(e) => onChange(e.target.value || undefined, true)}>
          <option value="">—</option>
          {(node.options ?? []).map((o) => <option key={o}>{o}</option>)}
        </select>
      );
    case 'number':
    case 'integer':
      return <input className="input sm" type="number" step={node.type === 'integer' ? 1 : 'any'} value={v ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />;
    case 'date':
      return <input className="input sm" type="date" value={v ?? ''} onChange={(e) => onChange(e.target.value || undefined, true)} />;
    case 'json':
      return (
        <input
          key={JSON.stringify(v)}
          className="input sm mono"
          placeholder='{"key": "value"}'
          defaultValue={v === undefined ? '' : JSON.stringify(v)}
          onBlur={(e) => {
            const s = e.target.value.trim();
            try { onChange(s ? JSON.parse(s) : undefined); } catch { onChange(s); }
          }}
        />
      );
    case 'string':
      return <textarea className="input sm" rows={1} value={v ?? ''} onChange={(e) => onChange(e.target.value)} />;
    default:
      return <input className="input sm" placeholder={t?.hint} value={v ?? ''} onChange={(e) => onChange(e.target.value)} />;
  }
}
