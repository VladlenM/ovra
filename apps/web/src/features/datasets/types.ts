export type SchemaField = { name: string; type: string; optional?: boolean; options?: string[]; description?: string };

export type FieldType = {
  type: string;
  label: string;
  hint: string;
  input: 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'date' | 'datetime' | 'list' | 'json';
  zod: string;
};
