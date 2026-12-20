import { z } from 'zod';

/**
 * The field types a dataset schema can use: the zod types people reach for most,
 * not all of zod. Each knows how to build its zod schema and how to show its code.
 */
export type FieldType = {
  type: string;
  label: string;
  hint: string;
  /** Which input the web app renders for a value of this type. */
  input: 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'date' | 'datetime' | 'list' | 'json';
  zod: (f: SchemaField) => z.ZodType;
  code: (f: SchemaField) => string;
};

export type SchemaField = { name: string; type: string; optional?: boolean; options?: string[]; description?: string };

const opts = (f: SchemaField) => (f.options ?? []).map((o) => o.trim()).filter(Boolean);

export const FIELD_TYPES: FieldType[] = [
  { type: 'string', label: 'Text', hint: 'Any text', input: 'textarea', zod: () => z.string(), code: () => 'z.string()' },
  { type: 'number', label: 'Number', hint: 'Any number, like 4.5', input: 'number', zod: () => z.number(), code: () => 'z.number()' },
  { type: 'integer', label: 'Whole number', hint: 'Like 3 or 120', input: 'number', zod: () => z.number().int(), code: () => 'z.number().int()' },
  { type: 'boolean', label: 'Yes / No', hint: 'true or false', input: 'boolean', zod: () => z.boolean(), code: () => 'z.boolean()' },
  {
    type: 'enum', label: 'One of a list', hint: 'Pick from fixed values', input: 'select',
    zod: (f) => (opts(f).length ? z.enum(opts(f) as [string, ...string[]]) : z.string()),
    code: (f) => `z.enum([${opts(f).map((o) => JSON.stringify(o)).join(', ')}])`,
  },
  { type: 'email', label: 'Email', hint: 'name@example.com', input: 'text', zod: () => z.email(), code: () => 'z.email()' },
  { type: 'url', label: 'URL', hint: 'https://…', input: 'text', zod: () => z.url(), code: () => 'z.url()' },
  { type: 'uuid', label: 'UUID', hint: '123e4567-e89b-…', input: 'text', zod: () => z.uuid(), code: () => 'z.uuid()' },
  { type: 'date', label: 'Date', hint: 'YYYY-MM-DD', input: 'date', zod: () => z.iso.date(), code: () => 'z.iso.date()' },
  { type: 'datetime', label: 'Date and time', hint: 'ISO 8601, like 2026-12-19T10:00:00Z', input: 'datetime', zod: () => z.iso.datetime(), code: () => 'z.iso.datetime()' },
  { type: 'string[]', label: 'List of text', hint: 'Several values', input: 'list', zod: () => z.array(z.string()), code: () => 'z.array(z.string())' },
  { type: 'number[]', label: 'List of numbers', hint: 'Several numbers', input: 'list', zod: () => z.array(z.number()), code: () => 'z.array(z.number())' },
  { type: 'json', label: 'Any JSON', hint: 'Object, array or value', input: 'json', zod: () => z.json(), code: () => 'z.json()' },
];

export const fieldType = (type: string) => FIELD_TYPES.find((t) => t.type === type);
