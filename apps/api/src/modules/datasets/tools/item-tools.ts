import { BadRequestException } from '@nestjs/common';
import { assertValidFields } from '../schema/dataset-schema';
import type { SchemaField, SchemaNode } from '../schema/field-types';

/**
 * Tools a dataset row knows about, so a "prompt" run can play an agent:
 * the model sees these tools, and Ovra answers its calls from the recorded or written answers (mocks).
 *
 *   name         exactly as in your code
 *   description  what the model reads to decide when to call it
 *   input        the tool's input schema (what the model sends)
 *   output       the shape of an answer (optional; without it an answer is any JSON)
 *   mock         answer calls from `calls`; off: the tool is listed but answers "no mock"
 *   calls        answers: `input` set = only for that input; `input` null = for any input
 */
export type ToolCall = { input: Record<string, unknown> | null; output: unknown };
export type ItemTool = { name: string; description: string; input: SchemaField[]; output: SchemaField[]; mock: boolean; calls: ToolCall[] };

const NAME = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;
const FIELD = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function assertValidTools(raw: unknown): ItemTool[] {
  if (!Array.isArray(raw)) throw new BadRequestException('Tools must be a list.');
  if (raw.length > 30) throw new BadRequestException('At most 30 tools per row.');
  const seen = new Set<string>();
  return raw.map((t: any, i) => {
    const name = String(t?.name ?? '').trim();
    const where = name ? `Tool ${name}` : `Tool ${i + 1}`;
    if (!NAME.test(name)) throw new BadRequestException(`${where}: the name must match your code, like searchOrders (letters, digits, _ and -).`);
    if (seen.has(name)) throw new BadRequestException(`${where}: the name is used twice.`);
    seen.add(name);
    const calls = Array.isArray(t?.calls) ? t.calls : [];
    if (calls.length > 50) throw new BadRequestException(`${where}: at most 50 answers.`);
    return {
      name,
      description: String(t?.description ?? '').slice(0, 4000),
      input: assertValidFields(t?.input ?? [], `${where} input`),
      output: assertValidFields(t?.output ?? [], `${where} output`),
      mock: t?.mock !== false,
      calls: calls.map((c: any) => ({
        input: c?.input && typeof c.input === 'object' && !Array.isArray(c.input) ? c.input : null,
        output: c?.output ?? null,
      })),
    };
  });
}

// ---------- prefill from a trace ----------

const parse = (v: unknown): any => {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
};

/** JSON Schema (as the AI SDK records tool inputs) → the schema editor's fields. */
export function jsonSchemaToFields(schema: any): SchemaField[] {
  if (!schema || schema.type !== 'object' || typeof schema.properties !== 'object') return [];
  const required = new Set<string>(schema.required ?? []);
  return Object.entries(schema.properties)
    .filter(([key]) => FIELD.test(key))
    .map(([key, s]: [string, any]) => ({ name: key, ...nodeFromJsonSchema(s), ...(required.has(key) ? {} : { optional: true }), ...(s?.description ? { description: String(s.description) } : {}) }));
}

function nodeFromJsonSchema(s: any, depth = 0): SchemaNode {
  if (!s || depth > 5) return { type: 'json' };
  const type = Array.isArray(s.type) ? s.type.find((t: string) => t !== 'null') : s.type;
  if (Array.isArray(s.enum) && s.enum.every((v: unknown) => typeof v === 'string')) return { type: 'enum', options: s.enum };
  if (type === 'string') {
    const f: Record<string, string> = { email: 'email', uri: 'url', url: 'url', uuid: 'uuid', date: 'date', 'date-time': 'datetime' };
    return { type: f[s.format] ?? 'string' };
  }
  if (type === 'integer') return { type: 'integer' };
  if (type === 'number') return { type: 'number' };
  if (type === 'boolean') return { type: 'boolean' };
  if (type === 'array') return { type: 'array', of: nodeFromJsonSchema(s.items, depth + 1) };
  if (type === 'object' && s.properties) return { type: 'object', fields: jsonSchemaToFields(s) };
  return { type: 'json' };
}

/** A schema guessed from an example answer, so a recorded result gets an editable output shape. */
export function inferFields(value: unknown, depth = 0): SchemaField[] {
  if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 5) return [];
  return Object.entries(value as Record<string, unknown>)
    .filter(([key]) => FIELD.test(key))
    .map(([key, v]) => ({ name: key, ...inferNode(v, depth) }));
}

function inferNode(v: unknown, depth: number): SchemaNode {
  if (typeof v === 'string') return { type: 'string' };
  if (typeof v === 'number') return { type: Number.isInteger(v) ? 'integer' : 'number' };
  if (typeof v === 'boolean') return { type: 'boolean' };
  if (Array.isArray(v)) return { type: 'array', of: v.length ? inferNode(v[0], depth + 1) : { type: 'json' } };
  if (v && typeof v === 'object') return { type: 'object', fields: inferFields(v, depth + 1) };
  return { type: 'json' };
}

type SpanRow = { span_id: string; parent_id: string | null; operation: string | null; start_ms: number; attributes: string };

/**
 * The root agent's tools and its real calls, from a trace: names, descriptions and input schemas from
 * gen_ai.tool.definitions, answers from execute_tool spans. Tools of agents started inside a tool are left out.
 */
export function toolsFromTrace(spans: SpanRow[]): ItemTool[] {
  const byId = new Map(spans.map((s) => [s.span_id, s]));
  const insideTool = (s: SpanRow) => {
    for (let p = s.parent_id ? byId.get(s.parent_id) : undefined; p; p = p.parent_id ? byId.get(p.parent_id) : undefined) {
      if (p.operation === 'execute_tool') return true;
    }
    return false;
  };
  const own = spans.filter((s) => !insideTool(s)).sort((a, b) => a.start_ms - b.start_ms);

  const defs = new Map<string, any>();
  for (const s of own.filter((s) => s.operation === 'chat')) {
    const list = parse(parse(s.attributes)['gen_ai.tool.definitions']);
    if (Array.isArray(list)) for (const d of list) if (d?.name) defs.set(d.name, d);
  }
  const calls = new Map<string, { input: any; output: any }[]>();
  for (const s of own.filter((s) => s.operation === 'execute_tool')) {
    const a = parse(s.attributes);
    const name = String(a['gen_ai.tool.name'] ?? '');
    if (!name) continue;
    const list = calls.get(name) ?? [];
    list.push({ input: parse(a['gen_ai.tool.call.arguments']) ?? {}, output: parse(a['gen_ai.tool.call.result']) ?? null });
    calls.set(name, list);
  }

  const names = [...new Set([...defs.keys(), ...calls.keys()])].filter((n) => NAME.test(n));
  return names.map((name) => {
    const d = defs.get(name);
    const recorded = calls.get(name) ?? [];
    // Each answer is kept for the input it was recorded with. A run that calls the tool differently gets
    // "no recorded answer" (and the run says the replay went off the recording) instead of another call's data.
    return {
      name,
      description: String(d?.description ?? ''),
      input: d ? jsonSchemaToFields(d.inputSchema ?? d.parameters) : inferFields(recorded[0]?.input),
      output: inferFields(recorded.find((c) => c.output && typeof c.output === 'object')?.output),
      mock: recorded.length > 0,
      calls: recorded.map((c) => ({ input: c.input && typeof c.input === 'object' && !Array.isArray(c.input) ? c.input : null, output: c.output })),
    };
  });
}
