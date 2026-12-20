/**
 * Builds one summary row per trace from AI SDK 7 spans
 * (OpenTelemetry GenAI conventions: invoke_agent, chat, execute_tool).
 */
import type { FlatSpan } from './span.types';

type Part = { type: string; content?: string; name?: string; arguments?: unknown; result?: unknown };
type Message = { role: string; parts?: Part[] };

export function parseMessages(raw: unknown): Message[] {
  if (Array.isArray(raw)) return raw as Message[];
  if (typeof raw !== 'string') return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const textOf = (m?: Message) =>
  (m?.parts ?? [])
    .filter((p) => p.type === 'text' && typeof p.content === 'string')
    .map((p) => p.content)
    .join('\n')
    .trim();

export type TraceSummary = {
  traceId: string;
  name: string;
  model: string | null;
  input: string | null;
  output: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  durationMs: number;
  status: 'ok' | 'error';
  error: string | null;
  tools: string[];
  context: Record<string, unknown>;
  complete: boolean;
  runId: string | null;
  itemId: string | null;
  startedAt: number;
};

export function summarize(traceId: string, spans: FlatSpan[]): TraceSummary {
  const ids = new Set(spans.map((s) => s.spanId));
  const roots = spans.filter((s) => !s.parentId || !ids.has(s.parentId));
  const root =
    roots.find((s) => s.operation === 'invoke_agent') ??
    roots.sort((a, b) => a.startMs - b.startMs)[0] ??
    spans[0];
  const ra = root.attributes;
  const chats = spans.filter((s) => s.operation === 'chat').sort((a, b) => a.startMs - b.startMs);
  const lastChat = chats[chats.length - 1];

  const inputMsgs = parseMessages(ra['gen_ai.input.messages'] ?? chats[0]?.attributes['gen_ai.input.messages']);
  const outputMsgs = parseMessages(ra['gen_ai.output.messages'] ?? lastChat?.attributes['gen_ai.output.messages']);
  const lastUser = [...inputMsgs].reverse().find((m) => m.role === 'user');
  const finalText = [...outputMsgs]
    .reverse()
    .flatMap((m) => [...(m.parts ?? [])].reverse())
    .find((p) => p.type === 'text' && p.content)?.content;

  // Every model call counts, including ones made by an agent that a tool started inside this trace.
  // The root agent's own usage only covers its own calls, so it is the fallback, not the total.
  const sum = (key: string) => {
    const vals = chats.map((c) => c.attributes[key]).filter((v): v is number => typeof v === 'number');
    if (vals.length) return vals.reduce((a, b) => a + b, 0);
    const own = ra[key];
    return typeof own === 'number' ? own : null;
  };

  const context: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ra)) {
    if (k.startsWith('ai.settings.context.')) context[k.slice('ai.settings.context.'.length)] = v;
  }
  // A tool that failed is part of the story the agent can recover from (it got the error and went on),
  // so it doesn't fail the trace; the agent itself or a model call failing does.
  const byId = new Map(spans.map((s) => [s.spanId, s]));
  const inTool = (s: (typeof spans)[number]) => {
    for (let p: (typeof spans)[number] | undefined = s; p; p = p.parentId ? byId.get(p.parentId) : undefined) if (p.operation === 'execute_tool') return true;
    return false;
  };
  const errorSpan = root.status === 2 ? root : spans.find((s) => s.status === 2 && !inTool(s));
  const start = Math.min(...spans.map((s) => s.startMs));
  const end = Math.max(...spans.map((s) => s.endMs));

  return {
    traceId,
    name: String(ra['gen_ai.agent.name'] ?? ra['gen_ai.request.model'] ?? root.name),
    model: (ra['gen_ai.request.model'] as string) ?? (lastChat?.attributes['gen_ai.request.model'] as string) ?? null,
    input: lastUser ? textOf(lastUser) : null,
    output: finalText?.trim() ?? null,
    inputTokens: sum('gen_ai.usage.input_tokens'),
    outputTokens: sum('gen_ai.usage.output_tokens'),
    durationMs: Math.max(0, end - start),
    status: errorSpan ? 'error' : 'ok',
    error: errorSpan ? errorSpan.statusMessage ?? 'Error' : null,
    tools: [...new Set(spans.filter((s) => s.operation === 'execute_tool').map((s) => String(s.attributes['gen_ai.tool.name'])))],
    context,
    complete: root.operation === 'invoke_agent' || !root.parentId,
    runId: (context['ovraRunId'] as string) ?? null,
    itemId: (context['ovraItemId'] as string) ?? null,
    startedAt: Math.round(start),
  };
}
