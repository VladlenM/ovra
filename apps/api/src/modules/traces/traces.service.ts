import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { Score, ScoringService } from '../evaluators/scoring.service';
import type { FlatSpan } from './span.types';
import { summarize } from './trace-summary';

export type TraceQuery = { search?: string; name?: string; status?: string; limit?: string; before?: string; scope?: string };

@Injectable()
export class TracesService implements OnModuleInit {
  constructor(private readonly db: DatabaseService, private readonly scoring: ScoringService) {}

  /** Summary fixes that need old rows recomputed. Bump when trace-summary.ts changes what it counts. */
  private static readonly SUMMARY_VERSION = 4;

  onModuleInit() {
    const { user_version } = this.db.one('PRAGMA user_version') as { user_version: number };
    if (user_version >= TracesService.SUMMARY_VERSION) return;
    // v2: token totals include nested agents (an agent called from a tool). v4: a failed tool call alone doesn't fail the trace.
    this.db.transaction(() => {
      for (const { trace_id } of this.db.all('SELECT trace_id FROM traces')) {
        const spans = this.spansOf(trace_id);
        if (!spans.length) continue;
        const s = summarize(trace_id, spans);
        this.db.run('UPDATE traces SET input_tokens = ?, output_tokens = ?, status = ?, error = ? WHERE trace_id = ?', s.inputTokens, s.outputTokens, s.status, s.error, trace_id);
      }
    });
    this.db.run(`PRAGMA user_version = ${TracesService.SUMMARY_VERSION}`);
  }

  /* ---------- writes (used by ingest) ---------- */

  saveSpans(spans: FlatSpan[]): Set<string> {
    const traceIds = new Set<string>();
    this.db.transaction(() => {
      for (const s of spans) {
        this.db.run(
          `INSERT OR REPLACE INTO spans (span_id, trace_id, parent_id, name, operation, start_ms, end_ms, status, status_message, attributes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          s.spanId, s.traceId, s.parentId, s.name, s.operation, s.startMs, s.endMs, s.status, s.statusMessage, JSON.stringify(s.attributes),
        );
        traceIds.add(s.traceId);
      }
    });
    return traceIds;
  }

  /** Rebuilds the summary row of a trace from its spans; scores it once the root span is in. */
  refresh(traceId: string) {
    const spans = this.spansOf(traceId);
    if (!spans.length) return;
    const s = summarize(traceId, spans);
    this.db.run(
      `INSERT INTO traces (trace_id, name, model, input, output, input_tokens, output_tokens, duration_ms, status, error, tools, context, span_count, complete, run_id, item_id, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(trace_id) DO UPDATE SET name=excluded.name, model=excluded.model, input=excluded.input, output=excluded.output,
         input_tokens=excluded.input_tokens, output_tokens=excluded.output_tokens, duration_ms=excluded.duration_ms, status=excluded.status,
         error=excluded.error, tools=excluded.tools, context=excluded.context, span_count=excluded.span_count, complete=excluded.complete,
         run_id=excluded.run_id, item_id=excluded.item_id, started_at=excluded.started_at`,
      s.traceId, s.name, s.model, s.input, s.output, s.inputTokens, s.outputTokens, s.durationMs, s.status, s.error,
      JSON.stringify(s.tools), JSON.stringify(s.context), spans.length, s.complete ? 1 : 0, s.runId, s.itemId, s.startedAt,
    );
    if (s.complete) this.scoring.scoreTrace(traceId);
  }

  /* ---------- reads ---------- */

  list(q: TraceQuery) {
    const where: string[] = [];
    const params: any[] = [];
    if (q.scope !== 'all') where.push('run_id IS NULL');
    if (q.name) (where.push('name = ?'), params.push(q.name));
    if (q.status === 'error' || q.status === 'ok') (where.push('status = ?'), params.push(q.status));
    if (q.before) (where.push('started_at < ?'), params.push(Number(q.before)));
    if (q.search) (where.push('(input LIKE ? OR output LIKE ? OR trace_id = ?)'), params.push(`%${q.search}%`, `%${q.search}%`, q.search));
    const limit = Math.min(Number(q.limit ?? 50), 200);
    const rows = this.db.all(`SELECT * FROM traces ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY started_at DESC LIMIT ?`, ...params, limit);
    const list = this.withScores(rows);
    return q.status === 'failed' ? list.filter((t) => t.scores.some((s) => s.status === 'done' && !s.passed)) : list;
  }

  names(): string[] {
    return this.db.all('SELECT name, COUNT(*) AS n FROM traces WHERE run_id IS NULL GROUP BY name ORDER BY n DESC').map((r) => r.name);
  }

  detail(traceId: string) {
    const row = this.db.one('SELECT * FROM traces WHERE trace_id = ?', traceId);
    if (!row) throw new NotFoundException();
    const item = row.item_id ? this.db.one('SELECT expected FROM dataset_items WHERE id = ?', row.item_id) : null;
    return { ...this.withScores([row])[0], expected: item?.expected ?? null, spans: this.spansOf(traceId) };
  }

  /** Trace rows of one experiment run, keyed by dataset item id. */
  byRun(runId: string) {
    const rows = this.db.all('SELECT * FROM traces WHERE run_id = ?', runId);
    return new Map(this.withScores(rows).map((t) => [t.itemId as string, t]));
  }

  remove(traceIds: string[]) {
    this.db.transaction(() => {
      for (const id of traceIds) {
        this.db.run('DELETE FROM spans WHERE trace_id = ?', id);
        this.db.run('DELETE FROM traces WHERE trace_id = ?', id);
      }
    });
  }

  spansOf(traceId: string): FlatSpan[] {
    return this.db.all('SELECT * FROM spans WHERE trace_id = ? ORDER BY start_ms', traceId).map((r) => ({
      spanId: r.span_id, traceId: r.trace_id, parentId: r.parent_id, name: r.name, operation: r.operation,
      startMs: r.start_ms, endMs: r.end_ms, status: r.status, statusMessage: r.status_message, attributes: JSON.parse(r.attributes),
    }));
  }

  private withScores(rows: any[]) {
    const scores = this.scoring.scoresFor(rows.map((r) => r.trace_id));
    return rows.map((r) => toDto(r, scores.get(r.trace_id) ?? []));
  }
}

function toDto(r: any, scores: Score[]) {
  return {
    traceId: r.trace_id as string,
    name: r.name as string,
    model: r.model as string | null,
    input: r.input as string | null,
    output: r.output as string | null,
    inputTokens: r.input_tokens as number | null,
    outputTokens: r.output_tokens as number | null,
    durationMs: r.duration_ms as number,
    status: r.status as string,
    error: r.error as string | null,
    tools: JSON.parse(r.tools) as string[],
    context: JSON.parse(r.context) as Record<string, unknown>,
    spanCount: r.span_count as number,
    runId: r.run_id as string | null,
    itemId: r.item_id as string | null,
    startedAt: r.started_at as number,
    scores,
  };
}
