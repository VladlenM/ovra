import { useEffect, useState } from 'react';
import type { FieldType, SchemaField } from '../types';

/** Edits one row value as a small form, following the dataset schema. Saves JSON on blur/change. */
export function ValueForm({ fields, types, value, onSave }: { fields: SchemaField[]; types: FieldType[]; value: string; onSave: (json: string) => void }) {
  const parse = () => {
    try {
      const v = JSON.parse(value || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  };
  const [obj, setObj] = useState<Record<string, any>>(parse);
  useEffect(() => setObj(parse()), [value]);

  const commit = (next: Record<string, any>) => {
    setObj(next);
    const json = JSON.stringify(next);
    if (json !== value) onSave(json);
  };
  const set = (k: string, v: unknown, save = false) => {
    const next = { ...obj };
    if (v === undefined || v === '') delete next[k];
    else next[k] = v;
    save ? commit(next) : setObj(next);
  };
  const blur = () => commit(obj);

  return (
    <div className="value-form">
      {fields.map((f) => {
        const t = types.find((x) => x.type === f.type);
        const v = obj[f.name];
        let control;
        switch (t?.input) {
          case 'boolean':
            control = (
              <select className="select sm" value={v === true ? 'true' : v === false ? 'false' : ''} onChange={(e) => set(f.name, e.target.value === '' ? undefined : e.target.value === 'true', true)}>
                <option value="">—</option><option value="true">Yes</option><option value="false">No</option>
              </select>
            );
            break;
          case 'select':
            control = (
              <select className="select sm" value={v ?? ''} onChange={(e) => set(f.name, e.target.value || undefined, true)}>
                <option value="">—</option>
                {(f.options ?? []).map((o) => <option key={o}>{o}</option>)}
              </select>
            );
            break;
          case 'number':
            control = <input className="input sm" type="number" value={v ?? ''} onChange={(e) => set(f.name, e.target.value === '' ? undefined : Number(e.target.value))} onBlur={blur} />;
            break;
          case 'date':
            control = <input className="input sm" type="date" value={v ?? ''} onChange={(e) => set(f.name, e.target.value, true)} />;
            break;
          case 'list':
            control = (
              <input className="input sm" placeholder="a, b, c" defaultValue={Array.isArray(v) ? v.join(', ') : ''}
                onBlur={(e) => {
                  const parts = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                  commit({ ...obj, [f.name]: f.type === 'number[]' ? parts.map(Number) : parts });
                }} />
            );
            break;
          case 'json':
            control = (
              <input className="input sm mono" placeholder='{"key": "value"}' defaultValue={v === undefined ? '' : JSON.stringify(v)}
                onBlur={(e) => {
                  try { commit({ ...obj, [f.name]: e.target.value ? JSON.parse(e.target.value) : undefined }); } catch { commit({ ...obj, [f.name]: e.target.value }); }
                }} />
            );
            break;
          case 'textarea':
            control = <textarea className="input sm" rows={1} value={v ?? ''} onChange={(e) => set(f.name, e.target.value)} onBlur={blur} />;
            break;
          default:
            control = <input className="input sm" placeholder={t?.hint} value={v ?? ''} onChange={(e) => set(f.name, e.target.value)} onBlur={blur} />;
        }
        return (
          <label key={f.name} className="vf-row">
            <span className="vf-name">{f.name}{!f.optional && <i>*</i>}</span>
            {control}
          </label>
        );
      })}
    </div>
  );
}
