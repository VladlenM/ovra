import { all, id, one, run, tx } from './db';
import { evaluate } from './evaluators';
import { FlatSpan, summarize } from './otlp';

/* ------------------------------ API keys ------------------------------ */

export function createKey(name: string) {
  const key = `ov_${crypto.randomUUID().replace(/-/g, '')}`;
  const row = { id: id('key'), name: name || 'Default key', key, created_at: Date.now() };
  run('INSERT INTO api_keys (id, name, key, created_at) VALUES (?, ?, ?, ?)', row.id, row.name, row.key, row.created_at);
  return row;
}

export function checkKey(key: string | undefined): boolean {
  if (!key) return false;
  const row = one('SELECT id FROM api_keys WHERE key = ?', key);
  if (row) run('UPDATE api_keys SET last_used_at = ? WHERE id = ?', Date.now(), row.id);
  return !!row;
}

/** A first key exists from the start, so the setup screen can show a working snippet. */
export function ensureFirstKey() {
  if (!one('SELECT id FROM api_keys LIMIT 1')) createKey('Default key');
}

/* ------------------------------ ingest ------------------------------ */

export function ingest(spans: FlatSpan[]) {
  const traceIds = new Set<string>();
  tx(() => {
    for (const s of spans) {
      run(
        `INSERT OR REPLACE INTO spans (span_id, trace_id, parent_id, name, operation, start_ms, end_ms, status, status_message, attributes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        s.spanId, s.traceId, s.parentId, s.name, s.operation, s.startMs, s.endMs, s.status, s.statusMessage, JSON.stringify(s.attributes),
      );
      traceIds.add(s.traceId);
    }
  });
  for (const t of traceIds) refreshTrace(t);
  return traceIds.size;
}

export function spansOf(traceId: string): FlatSpan[] {
  return all('SELECT * FROM spans WHERE trace_id = ? ORDER BY start_ms', traceId).map((r) => ({
    spanId: r.span_id,
    traceId: r.trace_id,
    parentId: r.parent_id,
    name: r.name,
    operation: r.operation,
    startMs: r.start_ms,
    endMs: r.end_ms,
    status: r.status,
    statusMessage: r.status_message,
    attributes: JSON.parse(r.attributes),
  }));
}

function refreshTrace(traceId: string) {
  const spans = spansOf(traceId);
  if (!spans.length) return;
  const s = summarize(traceId, spans);
  run(
    `INSERT INTO traces (trace_id, name, model, input, output, input_tokens, output_tokens, duration_ms, status, error, tools, context, span_count, complete, run_id, item_id, started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(trace_id) DO UPDATE SET name=excluded.name, model=excluded.model, input=excluded.input, output=excluded.output,
       input_tokens=excluded.input_tokens, output_tokens=excluded.output_tokens, duration_ms=excluded.duration_ms, status=excluded.status,
       error=excluded.error, tools=excluded.tools, context=excluded.context, span_count=excluded.span_count, complete=excluded.complete,
       run_id=excluded.run_id, item_id=excluded.item_id, started_at=excluded.started_at`,
    s.traceId, s.name, s.model, s.input, s.output, s.inputTokens, s.outputTokens, s.durationMs, s.status, s.error,
    JSON.stringify(s.tools), JSON.stringify(s.context), spans.length, s.complete ? 1 : 0, s.runId, s.itemId, s.startedAt,
  );
  if (s.complete) scoreTrace(traceId);
}

/* ------------------------------ scoring ------------------------------ */

export function scoreTrace(traceId: string) {
  const t = one('SELECT * FROM traces WHERE trace_id = ?', traceId);
  if (!t) return;
  const expected = t.item_id ? one('SELECT expected FROM dataset_items WHERE id = ?', t.item_id)?.expected ?? null : null;
  const evaluators = all('SELECT * FROM evaluators WHERE enabled = 1');
  for (const e of evaluators) {
    const inRun = !!t.run_id;
    if (!inRun && !e.live) continue; // live = also score everyday traffic
    if (e.target && e.target !== t.name) continue;
    const r = evaluate(e.type, JSON.parse(e.config), {
      output: t.output ?? '',
      expected,
      durationMs: t.duration_ms ?? 0,
      totalTokens: (t.input_tokens ?? 0) + (t.output_tokens ?? 0),
      tools: JSON.parse(t.tools),
    });
    if (!r) continue;
    run(
      `INSERT OR REPLACE INTO scores (trace_id, evaluator_id, passed, value, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      traceId, e.id, r.passed ? 1 : 0, r.value, r.reason, Date.now(),
    );
  }
}

/** Re-scores existing traces, e.g. after an evaluator is created or edited. */
export function rescore(limit = 500) {
  for (const t of all('SELECT trace_id FROM traces WHERE complete = 1 ORDER BY started_at DESC LIMIT ?', limit)) scoreTrace(t.trace_id);
}

export function scoresFor(traceIds: string[]) {
  if (!traceIds.length) return new Map<string, any[]>();
  const rows = all(
    `SELECT s.*, e.name AS evaluator_name FROM scores s JOIN evaluators e ON e.id = s.evaluator_id
     WHERE s.trace_id IN (${traceIds.map(() => '?').join(',')})`,
    ...traceIds,
  );
  const map = new Map<string, any[]>();
  for (const r of rows) {
    const list = map.get(r.trace_id) ?? [];
    list.push({ evaluatorId: r.evaluator_id, name: r.evaluator_name, passed: !!r.passed, value: r.value, reason: r.reason });
    map.set(r.trace_id, list);
  }
  return map;
}

export function traceRow(r: any, scores: any[] = []) {
  return {
    traceId: r.trace_id,
    name: r.name,
    model: r.model,
    input: r.input,
    output: r.output,
    inputTokens: r.input_tokens,
    outputTokens: r.output_tokens,
    durationMs: r.duration_ms,
    status: r.status,
    error: r.error,
    tools: JSON.parse(r.tools),
    context: JSON.parse(r.context),
    spanCount: r.span_count,
    runId: r.run_id,
    itemId: r.item_id,
    startedAt: r.started_at,
    scores,
  };
}
