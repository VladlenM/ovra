/**
 * Evaluators are small, deterministic checks. No model calls, no surprises:
 * the same output always gets the same score.
 */

export type EvalInput = {
  output: string;
  expected: string | null;
  durationMs: number;
  totalTokens: number;
  tools: string[];
};

export type EvalResult = { passed: boolean; value: number; reason: string };

type Check = {
  label: string;
  description: string;
  needsExpected?: boolean;
  fields: { key: string; label: string; type: 'text' | 'number' | 'boolean'; placeholder?: string }[];
  run: (i: EvalInput, c: Record<string, any>) => EvalResult;
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const words = (s: string) => norm(s).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(' ').filter(Boolean);
const pass = (ok: boolean, reason: string, value = ok ? 1 : 0): EvalResult => ({ passed: ok, value, reason });

export const CHECKS: Record<string, Check> = {
  contains: {
    label: 'Contains text',
    description: 'The answer must include this text.',
    fields: [
      { key: 'text', label: 'Text', type: 'text', placeholder: 'e.g. refund' },
      { key: 'caseSensitive', label: 'Match case', type: 'boolean' },
    ],
    run: (i, c) => {
      const t = String(c.text ?? '');
      const ok = c.caseSensitive ? i.output.includes(t) : norm(i.output).includes(norm(t));
      return pass(ok, ok ? `Found “${t}”.` : `“${t}” is missing.`);
    },
  },
  not_contains: {
    label: 'Does not contain',
    description: 'The answer must never include this text.',
    fields: [{ key: 'text', label: 'Text', type: 'text', placeholder: 'e.g. As an AI' }],
    run: (i, c) => {
      const t = String(c.text ?? '');
      const ok = !norm(i.output).includes(norm(t));
      return pass(ok, ok ? `No “${t}”.` : `Found “${t}”.`);
    },
  },
  regex: {
    label: 'Matches pattern',
    description: 'The answer must match a regular expression.',
    fields: [{ key: 'pattern', label: 'Pattern', type: 'text', placeholder: '^\\d+ items?$' }],
    run: (i, c) => {
      try {
        const ok = new RegExp(String(c.pattern ?? ''), 'i').test(i.output);
        return pass(ok, ok ? 'Pattern matched.' : 'Pattern did not match.');
      } catch {
        return pass(false, 'The pattern is not a valid regular expression.');
      }
    },
  },
  json: {
    label: 'Valid JSON',
    description: 'The answer must be parseable JSON.',
    fields: [],
    run: (i) => {
      try {
        JSON.parse(i.output.replace(/^```(json)?\s*|\s*```$/g, ''));
        return pass(true, 'Parsed as JSON.');
      } catch (e: any) {
        return pass(false, `Not JSON: ${e.message}`);
      }
    },
  },
  length: {
    label: 'Length',
    description: 'Keep answers within a range of characters.',
    fields: [
      { key: 'min', label: 'Min chars', type: 'number' },
      { key: 'max', label: 'Max chars', type: 'number' },
    ],
    run: (i, c) => {
      const n = i.output.length;
      const min = Number(c.min ?? 0);
      const max = Number(c.max ?? Infinity) || Infinity;
      const ok = n >= min && n <= max;
      return pass(ok, `${n} characters.`);
    },
  },
  latency: {
    label: 'Response time',
    description: 'The whole call must finish within a time limit.',
    fields: [{ key: 'ms', label: 'Max milliseconds', type: 'number', placeholder: '3000' }],
    run: (i, c) => {
      const max = Number(c.ms ?? 3000);
      const ok = i.durationMs <= max;
      return pass(ok, `${Math.round(i.durationMs)} ms (limit ${max} ms).`);
    },
  },
  tokens: {
    label: 'Token budget',
    description: 'Input plus output tokens must stay under a budget.',
    fields: [{ key: 'max', label: 'Max tokens', type: 'number', placeholder: '2000' }],
    run: (i, c) => {
      const max = Number(c.max ?? 2000);
      const ok = i.totalTokens <= max;
      return pass(ok, `${i.totalTokens} tokens (budget ${max}).`);
    },
  },
  tool_used: {
    label: 'Uses a tool',
    description: 'The agent must call this tool.',
    fields: [{ key: 'tool', label: 'Tool name', type: 'text', placeholder: 'searchOrders' }],
    run: (i, c) => {
      const ok = i.tools.includes(String(c.tool ?? ''));
      return pass(ok, ok ? `Called ${c.tool}.` : `Did not call ${c.tool}. Called: ${i.tools.join(', ') || 'nothing'}.`);
    },
  },
  exact: {
    label: 'Matches expected',
    description: 'The answer equals the expected answer (ignores case and spacing).',
    needsExpected: true,
    fields: [],
    run: (i) => {
      const ok = norm(i.output) === norm(i.expected ?? '');
      return pass(ok, ok ? 'Same as expected.' : 'Differs from expected.');
    },
  },
  includes_expected: {
    label: 'Includes expected',
    description: 'The expected answer appears somewhere in the answer.',
    needsExpected: true,
    fields: [],
    run: (i) => {
      const ok = norm(i.output).includes(norm(i.expected ?? ''));
      return pass(ok, ok ? 'Expected answer is included.' : 'Expected answer is not included.');
    },
  },
  similar: {
    label: 'Similar to expected',
    description: 'Word overlap with the expected answer (F1) must reach a threshold.',
    needsExpected: true,
    fields: [{ key: 'threshold', label: 'Threshold 0–1', type: 'number', placeholder: '0.6' }],
    run: (i, c) => {
      const a = words(i.output);
      const b = words(i.expected ?? '');
      if (!a.length || !b.length) return pass(false, 'Nothing to compare.', 0);
      const bag = new Map<string, number>();
      for (const w of b) bag.set(w, (bag.get(w) ?? 0) + 1);
      let common = 0;
      for (const w of a) {
        const n = bag.get(w) ?? 0;
        if (n > 0) {
          common++;
          bag.set(w, n - 1);
        }
      }
      const p = common / a.length;
      const r = common / b.length;
      const f1 = p + r ? (2 * p * r) / (p + r) : 0;
      const t = Number(c.threshold ?? 0.6);
      return pass(f1 >= t, `Overlap ${f1.toFixed(2)} (needs ${t}).`, f1);
    },
  },
};

export function evaluate(type: string, config: Record<string, any>, input: EvalInput): EvalResult | null {
  const check = CHECKS[type];
  if (!check) return null;
  if (check.needsExpected && !input.expected) return null;
  return check.run(input, config);
}
