import { Icon } from '@/components/icons';
import { retype } from '../../lib/schema';
import type { FieldType, SchemaField, SchemaNode } from '../../types';
import { TypeSelect } from './TypeSelect';

type Props = { fields: SchemaField[]; types: FieldType[]; onChange: (f: SchemaField[]) => void };

/**
 * The schema drawn as the object it describes:
 *
 *   {
 *     customer: Object {
 *       name: Text
 *       + add key
 *     }
 *     + add key
 *   }
 *
 * You type a key and pick its type. Every object has its own “+ add key” under it,
 * and the + on any row puts a key inside that row (turning it into an object if needed).
 */
export function FieldsEditor({ fields, types, onChange, emptyText = 'No keys yet: rows are plain text.' }: Props & { emptyText?: string }) {
  return (
    <div className="tree">
      <div className="tree-brace">{'{'}</div>
      <Keys fields={fields} types={types} onChange={onChange} empty={emptyText} />
      <div className="tree-brace">{'}'}</div>
    </div>
  );
}

/** The keys of one object, plus its own “add key”. */
function Keys({ fields, types, onChange, empty }: Props & { empty?: string }) {
  const add = (at = fields.length) => onChange([...fields.slice(0, at), { name: '', type: 'string' }, ...fields.slice(at)]);
  return (
    <div className="tree-keys">
      {!fields.length && empty && <div className="tree-empty">{empty}</div>}
      {fields.map((f, i) => (
        <Row
          key={i}
          field={f}
          types={types}
          onChange={(next) => onChange(fields.map((x, j) => (j === i ? next : x)))}
          onRemove={() => onChange(fields.filter((_, j) => j !== i))}
          onEnter={() => add(i + 1)}
        />
      ))}
      <button className="tree-add" onClick={() => add()}>
        <Icon.plus size={13} /> add key
      </button>
    </div>
  );
}

/** Where a row's children live: the object itself, or the object at the end of a list (of lists…). */
function inner(n: SchemaNode): SchemaNode | null {
  if (n.type === 'object') return n;
  if (n.type === 'array') return inner(n.of ?? { type: 'string' });
  return null;
}
function withInner(n: SchemaNode, fields: SchemaField[]): SchemaNode {
  if (n.type === 'object') return { ...n, fields };
  return { ...n, of: withInner(n.of ?? { type: 'string' }, fields) };
}

function Row({ field, types, onChange, onRemove, onEnter }: { field: SchemaField; types: FieldType[]; onChange: (f: SchemaField) => void; onRemove: () => void; onEnter: () => void }) {
  const obj = inner(field);
  const node = (n: SchemaNode) => onChange({ ...field, ...n, name: field.name, optional: field.optional, description: field.description });

  // “+” on a row: a key inside it. A plain value becomes an object; a list of plain values becomes a list of objects.
  const addChild = () => {
    if (obj) return node(withInner(field, [...(obj.fields ?? []), { name: '', type: 'string' }]));
    const leaf = (n: SchemaNode): SchemaNode =>
      n.type === 'array' ? { ...n, of: leaf(n.of ?? { type: 'string' }) } : { type: 'object', fields: [{ name: '', type: 'string' }] };
    node(leaf(field));
  };

  return (
    <div className="tree-row">
      <div className="tree-line">
        <input
          className="tree-key"
          placeholder="key"
          autoFocus={!field.name}
          style={{ width: `calc(${Math.max(field.name.length, 3)}ch + 14px)` }}
          value={field.name}
          onChange={(e) => onChange({ ...field, name: e.target.value.replace(/[^A-Za-z0-9_]/g, '_') })}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), onEnter())}
        />
        <span className="tree-colon">:</span>
        <Chain node={field} types={types} onChange={node} />
        <button className={`tree-opt ${field.optional ? 'on' : ''}`} title={field.optional ? 'Optional: rows may leave it out. Click to make it required' : 'Required: every row must have it. Click to make it optional'} onClick={() => onChange({ ...field, optional: !field.optional })}>
          {field.optional ? 'optional' : 'required'}
        </button>
        <span className="tree-actions">
          <button className="tree-icon" title="Add a key inside" aria-label="Add a key inside" onClick={addChild}><Icon.plus size={13} /></button>
          <button className="tree-icon danger" title="Remove" aria-label="Remove" onClick={onRemove}><Icon.trash size={13} /></button>
        </span>
      </div>
      {obj && (
        <div className="tree-children">
          <Keys fields={obj.fields ?? []} types={types} onChange={(fields) => node(withInner(field, fields))} />
          <div className="tree-brace">{field.type === 'array' ? '}]' : '}'}</div>
        </div>
      )}
    </div>
  );
}

/** The type, and for lists “of <type>” (repeating for lists of lists), enum values, and the opening brace. */
function Chain({ node, types, onChange }: { node: SchemaNode; types: FieldType[]; onChange: (n: SchemaNode) => void }) {
  return (
    <>
      <TypeSelect compact types={types} value={node.type} onChange={(t) => onChange(retype(node, t))} />
      {node.type === 'array' && (
        <>
          <span className="tree-word">of</span>
          <Chain node={node.of ?? { type: 'string' }} types={types} onChange={(of) => onChange({ ...node, of })} />
        </>
      )}
      {node.type === 'enum' && (
        <input
          key={(node.options ?? []).join('|')}
          className="tree-options"
          placeholder="values, comma separated"
          defaultValue={(node.options ?? []).join(', ')}
          onBlur={(e) => onChange({ ...node, options: e.target.value.split(',').map((o) => o.trim()).filter(Boolean) })}
        />
      )}
      {node.type === 'object' && <span className="tree-brace inline">{'{'}</span>}
    </>
  );
}
