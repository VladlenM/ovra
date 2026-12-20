import { Icon } from '@/components/icons';
import { Switch } from '@/components/ui';
import { retype } from '../../lib/schema';
import type { FieldType, SchemaField, SchemaNode } from '../../types';
import { TypeSelect } from './TypeSelect';

type Props = { fields: SchemaField[]; types: FieldType[]; onChange: (f: SchemaField[]) => void; nested?: boolean };

/**
 * The fields of an object: you type the key, pick its type from the list.
 * Objects and lists open a nested block under the row, so structure is built by picking, not by writing zod.
 */
export function FieldsEditor({ fields, types, onChange, nested }: Props) {
  const set = (i: number, next: SchemaField) => onChange(fields.map((f, j) => (j === i ? next : f)));
  return (
    <div className={`fields ${nested ? 'nested' : ''}`}>
      {!nested && !!fields.length && (
        <div className="field-row field-head"><span>Key</span><span>Type</span><span>Required</span><span /></div>
      )}
      {fields.map((f, i) => (
        <div key={i} className="field">
          <div className="field-row">
            <input className="input mono" placeholder="key" value={f.name} onChange={(e) => set(i, { ...f, name: e.target.value.replace(/[^A-Za-z0-9_]/g, '_') })} />
            <TypeSelect types={types} value={f.type} onChange={(type) => set(i, { name: f.name, optional: f.optional, description: f.description, ...retype(f, type) })} />
            <span className="field-opt" title={f.optional ? 'Optional: may be left out' : 'Required'}>
              <Switch on={!f.optional} onChange={(v) => set(i, { ...f, optional: !v })} label="Required" />
            </span>
            <button className="btn ghost sm" aria-label="Remove field" onClick={() => onChange(fields.filter((_, j) => j !== i))}><Icon.trash /></button>
          </div>
          <NodeDetails node={f} types={types} onChange={(n) => set(i, { ...f, ...n })} />
        </div>
      ))}
      <button className={`btn sm ${nested ? 'ghost add-nested' : ''}`} onClick={() => onChange([...fields, { name: '', type: 'string' }])}>
        <Icon.plus /> {nested ? 'Add key' : 'Add field'}
      </button>
    </div>
  );
}

/** What a type needs beyond its name: allowed values, inner fields, or the type of list items. */
function NodeDetails({ node, types, onChange }: { node: SchemaNode; types: FieldType[]; onChange: (n: SchemaNode) => void }) {
  if (node.type === 'enum') {
    return (
      <input
        key={(node.options ?? []).join('|')}
        className="input field-options"
        placeholder="Allowed values, separated by commas: billing, bug, other"
        defaultValue={(node.options ?? []).join(', ')}
        onBlur={(e) => onChange({ ...node, options: e.target.value.split(',').map((o) => o.trim()).filter(Boolean) })}
      />
    );
  }
  if (node.type === 'object') {
    return (
      <div className="field-children">
        <FieldsEditor nested types={types} fields={node.fields ?? []} onChange={(fields) => onChange({ ...node, fields })} />
      </div>
    );
  }
  if (node.type === 'array') {
    const of = node.of ?? { type: 'string' };
    return (
      <div className="field-children">
        <div className="item-row">
          <span className="item-label">Each item</span>
          <TypeSelect types={types} value={of.type} onChange={(type) => onChange({ ...node, of: retype(of, type) })} />
        </div>
        <NodeDetails node={of} types={types} onChange={(n) => onChange({ ...node, of: n })} />
      </div>
    );
  }
  return null;
}
