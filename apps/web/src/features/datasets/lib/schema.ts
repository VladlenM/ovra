import type { SchemaField, SchemaNode } from '../types';

/** What a node becomes when its type changes: keep what still fits, add what the new type needs. */
export function retype(node: SchemaNode, type: string): SchemaNode {
  const next: SchemaNode = { type };
  if (type === 'enum') next.options = node.options ?? [];
  if (type === 'object') next.fields = node.fields ?? [{ name: '', type: 'string' }];
  if (type === 'array') next.of = node.of ?? { type: 'string' };
  return next;
}

/** Drops fields that have no name yet, so a half-typed row doesn't break the preview. */
export function named(fields: SchemaField[]): SchemaField[] {
  return fields.filter((f) => f.name).map((f) => ({ ...f, ...prune(f) }));
}
function prune(n: SchemaNode): SchemaNode {
  if (n.type === 'object') return { ...n, fields: named(n.fields ?? []) };
  if (n.type === 'array') return { ...n, of: prune(n.of ?? { type: 'string' }) };
  return n;
}

/** A starting value for a new row or list item. */
export function blankValue(n: SchemaNode): unknown {
  switch (n.type) {
    case 'object': return blankObject(n.fields ?? []);
    case 'array': return [];
    case 'boolean': return false;
    case 'enum': return n.options?.[0] ?? '';
    case 'string': return '';
    default: return undefined;
  }
}
export function blankObject(fields: SchemaField[]) {
  const v: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.optional) continue;
    const b = blankValue(f);
    if (b !== undefined) v[f.name] = b;
  }
  return v;
}
