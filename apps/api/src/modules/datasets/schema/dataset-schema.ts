import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { SchemaField, SchemaNode, fieldType } from './field-types';

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_DEPTH = 6;

/** Older schemas stored lists as 'string[]' / 'number[]'. */
function legacy(type: string): SchemaNode | null {
  if (type === 'string[]') return { type: 'array', of: { type: 'string' } };
  if (type === 'number[]') return { type: 'array', of: { type: 'number' } };
  return null;
}

/** Cleans and checks one type node (and everything inside it). */
function checkNode(raw: any, where: string, depth: number): SchemaNode {
  if (depth > MAX_DEPTH) throw new BadRequestException(`${where}: nested too deep (at most ${MAX_DEPTH} levels).`);
  const type = String(raw?.type ?? '');
  const old = legacy(type);
  if (old) return old;
  if (!fieldType(type)) throw new BadRequestException(`${where}: unknown type “${type}”.`);
  const node: SchemaNode = { type };
  if (type === 'enum') {
    node.options = Array.isArray(raw?.options) ? raw.options.map((o: unknown) => String(o).trim()).filter(Boolean) : [];
    if (!node.options!.length) throw new BadRequestException(`${where}: add at least one allowed value.`);
  }
  if (type === 'object') node.fields = checkFields(raw?.fields ?? [], where, depth + 1);
  if (type === 'array') node.of = checkNode(raw?.of ?? { type: 'string' }, `${where} → each item`, depth + 1);
  return node;
}

function checkFields(fields: unknown, label: string, depth: number): SchemaField[] {
  if (!Array.isArray(fields)) throw new BadRequestException(`${label} must be a list of fields.`);
  const seen = new Set<string>();
  return fields.map((raw: any, i) => {
    const name = String(raw?.name ?? '').trim();
    const where = name ? `${label} → ${name}` : `${label}, field ${i + 1}`;
    if (!NAME.test(name)) throw new BadRequestException(`${where}: “${name}” is not a valid name. Use letters, digits and _, starting with a letter.`);
    if (seen.has(name)) throw new BadRequestException(`${where}: the name is used twice.`);
    seen.add(name);
    const f: SchemaField = { name, ...checkNode(raw, where, depth) };
    if (raw?.optional) f.optional = true;
    if (raw?.description) f.description = String(raw.description);
    return f;
  });
}

/** Checks the field list itself (names, types, options, nesting) before it is saved. */
export function assertValidFields(fields: unknown, label: string): SchemaField[] {
  return checkFields(fields, label, 1);
}

function nodeZod(n: SchemaNode): z.ZodType {
  if (n.type === 'object') return objectZod(n.fields ?? []);
  if (n.type === 'array') return z.array(nodeZod(n.of ?? { type: 'string' }));
  return fieldType(n.type)!.zod!(n);
}

function objectZod(fields: SchemaField[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const f of fields) {
    let s = nodeZod(f);
    if (f.description) s = s.describe(f.description);
    shape[f.name] = f.optional ? s.optional() : s;
  }
  return z.object(shape);
}

export const buildZod = objectZod;

function nodeCode(n: SchemaNode, indent: string): string {
  if (n.type === 'object') return objectCode(n.fields ?? [], indent);
  if (n.type === 'array') return `z.array(${nodeCode(n.of ?? { type: 'string' }, indent)})`;
  return fieldType(n.type)!.code(n);
}

function objectCode(fields: SchemaField[], indent: string): string {
  if (!fields.length) return 'z.object({})';
  const inner = indent + '  ';
  const lines = fields.map((f) => {
    let c = nodeCode(f, inner);
    if (f.description) c += `.describe(${JSON.stringify(f.description)})`;
    if (f.optional) c += '.optional()';
    return `${inner}${f.name}: ${c},`;
  });
  return `z.object({\n${lines.join('\n')}\n${indent}})`;
}

/** zod source for the schema, ready to paste into an app (e.g. generateObject). */
export function toZodCode(fields: SchemaField[]) {
  return fields.length ? objectCode(fields, '') : 'z.string()';
}

/** Brings a stored schema up to date (old list types become nested lists). */
export function normalize(fields: SchemaField[]): SchemaField[] {
  return fields.map((f) => {
    const old = legacy(f.type);
    if (old) return { ...f, ...old };
    if (f.type === 'object') return { ...f, fields: normalize(f.fields ?? []) };
    return f;
  });
}

/**
 * Validates one stored value (a JSON string) against a schema.
 * Returns readable problems, or an empty list when it fits or there is no schema.
 */
export function validateValue(fields: SchemaField[], raw: string): string[] {
  if (!fields.length) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return ['is not valid JSON'];
  }
  const r = buildZod(fields).safeParse(value);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.') || 'value'}: ${friendly(i.message)}`);
}

function friendly(message: string) {
  if (/received undefined/.test(message)) return 'is required';
  return message.replace(/^Invalid input: /, '').replace(/^Invalid option: /, '');
}
