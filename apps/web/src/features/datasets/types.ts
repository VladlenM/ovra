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

/** A tool a dataset row knows about. Prompt runs answer the model's calls from `calls` (mocks). */
export type ToolCall = { input: Record<string, unknown> | null; output: unknown };
export type ItemTool = { name: string; description: string; input: SchemaField[]; output: SchemaField[]; mock: boolean; calls: ToolCall[] };

export type Item = { id: string; input: string; expected: string; notes: string; sourceTraceId: string | null; tools: ItemTool[]; errors: string[] };
