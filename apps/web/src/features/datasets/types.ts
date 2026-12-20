/** A type in a dataset schema: leaves, or `object` with fields, or `array` of one type. */
export type SchemaNode = { type: string; options?: string[]; fields?: SchemaField[]; of?: SchemaNode };
export type SchemaField = SchemaNode & { name: string; optional?: boolean; description?: string };

export type FieldType = {
  type: string;
  label: string;
  hint: string;
  input: 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'date' | 'datetime' | 'json' | 'object' | 'array';
  zod: string;
};
