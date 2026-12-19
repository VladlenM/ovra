/** Helpers for OpenTelemetry GenAI spans from AI SDK 7. */

export type Span = { spanId: string; parentId: string | null; name: string; operation: string | null; startMs: number; endMs: number; status: number; statusMessage: string | null; attributes: Record<string, any> };
export type Part = { type: string; content?: string; name?: string; arguments?: unknown; result?: unknown; response?: unknown; id?: string };
export type Msg = { role: string; parts?: Part[] };

export const parse = (v: unknown): Msg[] => {
  if (Array.isArray(v)) return v;
  try { return JSON.parse(String(v ?? '[]')); } catch { return []; }
};

export const systemText = (v: unknown): string => {
  const arr: any = Array.isArray(v) ? v : (() => { try { return JSON.parse(String(v)); } catch { return null; } })();
  if (Array.isArray(arr)) return arr.map((p: any) => p.content ?? (p.parts ?? []).map((x: any) => x.content).join(' ')).join(' ');
  return String(v);
};

export const short = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

export function label(s: Span) {
  const a = s.attributes;
  if (s.operation === 'execute_tool') return `⚙ ${a['gen_ai.tool.name']}`;
  if (s.operation === 'chat') return `Model · ${a['gen_ai.request.model'] ?? ''}`;
  if (s.operation === 'agent_step') return s.name.replace('step', 'Step');
  if (s.operation === 'invoke_agent') return a['gen_ai.agent.name'] ?? 'Agent';
  return s.name;
}

