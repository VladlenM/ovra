import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { SchemaField, fieldType } from './field-types';

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Checks the field list itself (names, types, enum options) before it is saved. */
export function assertValidFields(fields: unknown, label: string): SchemaField[] {
  if (!Array.isArray(fields)) throw new BadRequestException(`${label} must be a list of fields.`);
  const seen = new Set<string>();
  return fields.map((raw: any, i) => {
    const f: SchemaField = {
      name: String(raw?.name ?? '').trim(),
      type: String(raw?.type ?? ''),
      optional: !!raw?.optional,
      options: Array.isArray(raw?.options) ? raw.options.map((o: unknown) => String(o).trim()).filter(Boolean) : undefined,
      description: raw?.description ? String(raw.description) : undefined,
    };
    const where = `${label}, field ${i + 1}`;
    if (!NAME.test(f.name)) throw new BadRequestException(`${where}: “${f.name}” is not a valid name. Use letters, digits and _, starting with a letter.`);
    if (seen.has(f.name)) throw new BadRequestException(`${where}: “${f.name}” is used twice.`);
    if (!fieldType(f.type)) throw new BadRequestException(`${where}: unknown type “${f.type}”.`);
    if (f.type === 'enum' && !f.options?.length) throw new BadRequestException(`${where}: “${f.name}” needs at least one option.`);
    seen.add(f.name);
    return f;
  });
}

export function buildZod(fields: SchemaField[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const f of fields) {
    const t = fieldType(f.type)!;
    let s = t.zod(f);
    if (f.description) s = s.describe(f.description);
    shape[f.name] = f.optional ? s.optional() : s;
  }
  return z.object(shape);
}

/** zod source for the schema, ready to paste into an app (e.g. generateObject). */
export function toZodCode(fields: SchemaField[]) {
  if (!fields.length) return 'z.string()';
  const lines = fields.map((f) => {
    let c = fieldType(f.type)!.code(f);
    if (f.description) c += `.describe(${JSON.stringify(f.description)})`;
    if (f.optional) c += '.optional()';
    return `  ${f.name}: ${c},`;
  });
  return `z.object({\n${lines.join('\n')}\n})`;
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
