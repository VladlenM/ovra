import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { evaluate } from './checks/checks';

export type Score = { evaluatorId: string; name: string; passed: boolean; value: number; reason: string };

/** Runs evaluators against traces and reads the scores back. */
@Injectable()
export class ScoringService {
  constructor(private readonly db: DatabaseService) {}

  scoreTrace(traceId: string) {
    const t = this.db.one('SELECT * FROM traces WHERE trace_id = ?', traceId);
    if (!t) return;
    const expected = t.item_id ? this.db.one('SELECT expected FROM dataset_items WHERE id = ?', t.item_id)?.expected ?? null : null;
    for (const e of this.db.all('SELECT * FROM evaluators WHERE enabled = 1')) {
      if (!t.run_id && !e.live) continue; // `live` = also score everyday traffic, not only experiment runs
      if (e.target && e.target !== t.name) continue;
      const r = evaluate(e.type, JSON.parse(e.config), {
        output: t.output ?? '',
        expected,
        durationMs: t.duration_ms ?? 0,
        totalTokens: (t.input_tokens ?? 0) + (t.output_tokens ?? 0),
        tools: JSON.parse(t.tools),
      });
      if (!r) continue;
      this.db.run(
        'INSERT OR REPLACE INTO scores (trace_id, evaluator_id, passed, value, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        traceId, e.id, r.passed ? 1 : 0, r.value, r.reason, Date.now(),
      );
    }
  }

  /** Re-scores recent traces, e.g. after an evaluator is created or edited. */
  rescoreRecent(limit = 500) {
    for (const t of this.db.all('SELECT trace_id FROM traces WHERE complete = 1 ORDER BY started_at DESC LIMIT ?', limit)) {
      this.scoreTrace(t.trace_id);
    }
  }

  scoresFor(traceIds: string[]): Map<string, Score[]> {
    const map = new Map<string, Score[]>();
    if (!traceIds.length) return map;
    const rows = this.db.all(
      `SELECT s.*, e.name AS evaluator_name FROM scores s JOIN evaluators e ON e.id = s.evaluator_id
       WHERE s.trace_id IN (${traceIds.map(() => '?').join(',')})`,
      ...traceIds,
    );
    for (const r of rows) {
      const list = map.get(r.trace_id) ?? [];
      list.push({ evaluatorId: r.evaluator_id, name: r.evaluator_name, passed: !!r.passed, value: r.value, reason: r.reason });
      map.set(r.trace_id, list);
    }
    return map;
  }
}
