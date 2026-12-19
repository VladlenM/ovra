export type Field = { key: string; label: string; type: 'text' | 'number' | 'boolean'; placeholder?: string };
export type Type = { type: string; label: string; description: string; needsExpected: boolean; fields: Field[] };
export type Evaluator = { id: string; name: string; type: string; config: Record<string, any>; target: string; live: boolean; enabled: boolean; scored: number; passed: number };
