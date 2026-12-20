/**
 * Turns a trace's spans into a readable transcript for the AI judge:
 * the instructions and conversation the app received, everything it did
 * (tool calls and their results), its final answer, and the expected answer if there is one.
 * Long parts are shortened in the middle so the judge sees beginnings and ends.
 */
type Span = { span_id: string; parent_id: string | null; operation: string | null; start_ms: number; attributes: string };
type Part = { type: string; id?: string; content?: unknown; name?: string; arguments?: unknown; response?: unknown; result?: unknown };
type Msg = { role: string; parts?: Part[] };

const PART_LIMIT = 6_000;
const TOTAL_LIMIT = 90_000;

const parse = (v: unknown): any => {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
};
const str = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
export function shorten(text: string, limit = PART_LIMIT) {
  if (text.length <= limit) return text;
  const head = Math.round(limit * 0.7);
  const tail = limit - head;
  return `${text.slice(0, head)}\n… [${text.length - limit} characters cut] …\n${text.slice(-tail)}`;
}

function render(messages: Msg[]): string[] {
  const out: string[] = [];
  // Results carry only the call id; the name is on the call.
  const names = new Map(messages.flatMap((m) => m.parts ?? []).filter((p) => p.type === 'tool_call' && p.id).map((p) => [p.id!, p.name ?? '']));
  for (const m of messages) {
    for (const p of m.parts ?? []) {
      if (p.type === 'text' && p.content) out.push(`[${m.role}] ${shorten(str(p.content))}`);
      else if (p.type === 'tool_call') out.push(`[${m.role} calls tool ${p.name ?? ''}] ${shorten(str(parse(p.arguments) ?? {}), 2_000)}`);
      else if (p.type === 'tool_call_response') out.push(`[tool ${p.name || names.get(p.id ?? '') || ''} returned] ${shorten(str(parse(p.response ?? p.result) ?? ''))}`);
      // reasoning and other internal parts are left out on purpose: the judge scores what the app did and said
    }
  }
  return out;
}

export type TranscriptInput = { spans: Span[]; expected?: string | null; fallbackOutput?: string | null; fallbackInput?: string | null };

export function buildTranscript({ spans, expected, fallbackOutput, fallbackInput }: TranscriptInput): string {
  const ids = new Set(spans.map((s) => s.span_id));
  const roots = spans.filter((s) => !s.parent_id || !ids.has(s.parent_id)).sort((a, b) => a.start_ms - b.start_ms);
  const root = roots.find((s) => s.operation === 'invoke_agent') ?? roots[0];
  const a = root ? (parse(root.attributes) as Record<string, unknown>) : {};

  const system = a['gen_ai.system_instructions'];
  const systemText = system == null ? '' : Array.isArray(parse(system)) ? (parse(system) as Part[]).map((p) => str(p.content ?? '')).join('\n') : str(parse(system));
  const input = render((parse(a['gen_ai.input.messages']) as Msg[]) ?? []);
  const output = render((parse(a['gen_ai.output.messages']) as Msg[]) ?? []);
  if (!output.length && fallbackOutput) output.push(`[assistant] ${shorten(fallbackOutput)}`);
  if (!input.length && fallbackInput) input.push(`[user] ${shorten(fallbackInput)}`);

  const sections = (sys: string, inp: string[]) =>
    [
      sys && `## Instructions the app gave the AI\n${sys}`,
      inp.length && `## What the AI received\n${inp.join('\n\n')}`,
      `## What the AI did and answered\n${output.length ? output.join('\n\n') : '(no answer recorded)'}`,
      expected?.trim() && `## Expected answer (from the dataset)\n${shorten(expected.trim())}`,
    ].filter(Boolean).join('\n\n');

  let text = sections(shorten(systemText), input);
  // Too long: keep the answer whole, trim instructions harder, then drop the oldest received messages.
  if (text.length > TOTAL_LIMIT) text = sections(shorten(systemText, 2_000), input);
  let kept = input;
  while (text.length > TOTAL_LIMIT && kept.length > 1) {
    kept = kept.slice(1);
    text = sections(shorten(systemText, 2_000), [`(${input.length - kept.length} earlier messages left out)`, ...kept]);
  }
  return text.length > TOTAL_LIMIT ? shorten(text, TOTAL_LIMIT) : text;
}
