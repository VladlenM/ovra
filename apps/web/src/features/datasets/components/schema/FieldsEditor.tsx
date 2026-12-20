import { Icon } from '@/components/icons';
import { Switch } from '@/components/ui';
import type { FieldType, SchemaField } from '../../types';
import { TypeSelect } from './TypeSelect';

/** Rows of name + type (+ options for “one of a list”) + optional. */
export function FieldsEditor({ fields, types, onChange }: { fields: SchemaField[]; types: FieldType[]; onChange: (f: SchemaField[]) => void }) {
  const set = (i: number, patch: Partial<SchemaField>) => onChange(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className="fields">
      {!!fields.length && (
        <div className="field-row field-head"><span>Name</span><span>Type</span><span>Required</span><span /></div>
      )}
      {fields.map((f, i) => (
        <div className="field-row" key={i}>
          <input className="input mono" placeholder="field_name" value={f.name} onChange={(e) => set(i, { name: e.target.value.replace(/\s+/g, '_') })} />
          <TypeSelect types={types} value={f.type} onChange={(type) => set(i, { type, options: type === 'enum' ? f.options ?? [] : undefined })} />
          <span className="field-opt" title={f.optional ? 'Optional: rows may leave it out' : 'Required: every row must have it'}>
            <Switch on={!f.optional} onChange={(v) => set(i, { optional: !v })} label="Required" />
          </span>
          <button className="btn ghost sm" aria-label="Remove field" onClick={() => onChange(fields.filter((_, j) => j !== i))}><Icon.trash /></button>
          {f.type === 'enum' && (
            <input
              className="input field-options"
              placeholder="Allowed values, separated by commas: billing, bug, other"
              defaultValue={(f.options ?? []).join(', ')}
              onBlur={(e) => set(i, { options: e.target.value.split(',').map((o) => o.trim()).filter(Boolean) })}
            />
          )}
        </div>
      ))}
      <button className="btn sm" onClick={() => onChange([...fields, { name: '', type: 'string' }])}><Icon.plus /> Add field</button>
    </div>
  );
}
