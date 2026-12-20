export type Field = { key: string; label: string; type: 'text' | 'textarea' | 'number' | 'boolean'; placeholder?: string };
export type Kind = 'decision' | 'check';
export type Type = { type: string; kind: Kind; label: string; description: string; needsExpected: boolean; fields: Field[] };
export type Evaluator = {
  id: string; name: string; type: string; kind: Kind; config: Record<string, any>;
  live: boolean; target: string; datasets: string[]; enabled: boolean;
  scored: number; passed: number; pending: number; waiting: number; failed: number;
};
