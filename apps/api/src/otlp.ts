/**
 * Turns OTLP/HTTP JSON (what @opentelemetry/exporter-trace-otlp-http sends)
 * into flat spans, and summarizes AI SDK GenAI spans into one trace row.
 */

export type FlatSpan = {
  spanId: string;
  traceId: string;
  parentId: string | null;
  name: string;
  operation: string | null;
  startMs: number;
  endMs: number;
  status: number;
  statusMessage: string | null;
  attributes: Record<string, unknown>;
};

function value(v: any): unknown {
  if (!v || typeof v !== 'object') return v;
  if ('stringValue' in v) return v.stringValue;
  if ('intValue' in v) return Number(v.intValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('boolValue' in v) return Boolean(v.boolValue);
  if ('arrayValue' in v) return (v.arrayValue?.values ?? []).map(value);
  if ('kvlistValue' in v) return attrs(v.kvlistValue?.values ?? []);
  if ('bytesValue' in v) return v.bytesValue;
  return null;
}

function attrs(list: any[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const a of list ?? []) out[a.key] = value(a.value);
  return out;
}

function hex(idValue: unknown): string {
  if (typeof idValue !== 'string') return '';
  // The JSON exporter sends hex; some senders use base64.
  if (/^[0-9a-f]+$/i.test(idValue)) return idValue.toLowerCase();
  return Buffer.from(idValue, 'base64').toString('hex');
}

const nsToMs = (ns: unknown) => Number(BigInt(String(ns ?? 0)) / 1000n) / 1000;

export function flatten(body: any): FlatSpan[] {
  const spans: FlatSpan[] = [];
  for (const rs of body?.resourceSpans ?? []) {
    for (const ss of rs.scopeSpans ?? []) {
      for (const s of ss.spans ?? []) {
        const a = attrs(s.attributes);
        spans.push({
          spanId: hex(s.spanId),
          traceId: hex(s.traceId),
          parentId: s.parentSpanId ? hex(s.parentSpanId) || null : null,
          name: s.name ?? 'span',
          operation: (a['gen_ai.operation.name'] as string) ?? null,
          startMs: nsToMs(s.startTimeUnixNano),
          endMs: nsToMs(s.endTimeUnixNano),
          status: s.status?.code ?? 0,
          statusMessage: s.status?.message ?? null,
          attributes: a,
        });
      }
    }
  }
  return spans.filter((s) => s.spanId && s.traceId);
}

/* ---------------- message helpers (GenAI semantic conventions) ---------------- */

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

  const sum = (key: string) => {
    const own = ra[key];
    if (typeof own === 'number') return own;
    const vals = chats.map((c) => c.attributes[key]).filter((v): v is number => typeof v === 'number');
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  };

  const context: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ra)) {
    if (k.startsWith('ai.settings.context.')) context[k.slice('ai.settings.context.'.length)] = v;
  }
  const errorSpan = spans.find((s) => s.status === 2);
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
