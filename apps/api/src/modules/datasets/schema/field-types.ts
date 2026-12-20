import { z } from 'zod';

/**
 * A type in a dataset schema. Leaves are the zod types people reach for most;
 * `object` holds named fields and `array` holds items of one type, so any
 * nesting can be built by picking types, without writing zod.
 */
export type SchemaNode = {
  type: string;
  /** For `enum`: the allowed values. */
  options?: string[];
  /** For `object`: its fields. */
  fields?: SchemaField[];
  /** For `array`: the type of each item. */
  of?: SchemaNode;
};

export type SchemaField = SchemaNode & { name: string; optional?: boolean; description?: string };

export type FieldType = {
  type: string;
  label: string;
  hint: string;
  /** Which input the web app renders for a value of this type. */
  input: 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'date' | 'datetime' | 'json' | 'object' | 'array';
  /** Leaf types only; object and array are built recursively in dataset-schema.ts. */
  zod?: (n: SchemaNode) => z.ZodType;
  code: (n: SchemaNode) => string;
};

const opts = (n: SchemaNode) => (n.options ?? []).map((o) => o.trim()).filter(Boolean);

export const FIELD_TYPES: FieldType[] = [
  { type: 'string', label: 'Text', hint: 'Any text', input: 'textarea', zod: () => z.string(), code: () => 'z.string()' },
  { type: 'number', label: 'Number', hint: 'Any number, like 4.5', input: 'number', zod: () => z.number(), code: () => 'z.number()' },
  { type: 'integer', label: 'Whole number', hint: 'Like 3 or 120', input: 'number', zod: () => z.number().int(), code: () => 'z.number().int()' },
  { type: 'boolean', label: 'Yes / No', hint: 'true or false', input: 'boolean', zod: () => z.boolean(), code: () => 'z.boolean()' },
  {
    type: 'enum', label: 'One of a list', hint: 'Pick from fixed values', input: 'select',
    zod: (n) => (opts(n).length ? z.enum(opts(n) as [string, ...string[]]) : z.string()),
    code: (n) => `z.enum([${opts(n).map((o) => JSON.stringify(o)).join(', ')}])`,
  },
  { type: 'object', label: 'Object', hint: 'Named fields inside', input: 'object', code: () => 'z.object({ … })' },
  { type: 'array', label: 'List', hint: 'Many items of one type', input: 'array', code: () => 'z.array(…)' },
  { type: 'email', label: 'Email', hint: 'name@example.com', input: 'text', zod: () => z.email(), code: () => 'z.email()' },
  { type: 'url', label: 'URL', hint: 'https://…', input: 'text', zod: () => z.url(), code: () => 'z.url()' },
  { type: 'uuid', label: 'UUID', hint: '123e4567-e89b-…', input: 'text', zod: () => z.uuid(), code: () => 'z.uuid()' },
  { type: 'date', label: 'Date', hint: 'YYYY-MM-DD', input: 'date', zod: () => z.iso.date(), code: () => 'z.iso.date()' },
  { type: 'datetime', label: 'Date and time', hint: 'ISO 8601, like 2026-12-19T10:00:00Z', input: 'datetime', zod: () => z.iso.datetime(), code: () => 'z.iso.datetime()' },
  { type: 'json', label: 'Any JSON', hint: 'Anything, unchecked', input: 'json', zod: () => z.json(), code: () => 'z.json()' },
];

export const fieldType = (type: string) => FIELD_TYPES.find((t) => t.type === type);
