import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { evaluate } from './checks/checks';
import { JudgeService } from './judge/judge.service';

export type ScoreStatus = 'done' | 'pending' | 'waiting' | 'error';
export type Score = { evaluatorId: string; name: string; kind: 'decision' | 'check'; status: ScoreStatus; passed: boolean; value: number; reason: string };

/**
 * Decides which evaluators apply to a trace and scores it.
 * Each answer is scored once per evaluator: a score row, once written, is never replaced automatically.
 */
@Injectable()
export class ScoringService {
  constructor(private readonly db: DatabaseService, private readonly judge: JudgeService) {}

  /** Does this evaluator look at this trace? Live traffic and dataset runs are chosen separately. */
  private applies(e: any, t: any, runDataset: string | null): boolean {
    if (!e.enabled) return false;
    if (t.run_id) return !!runDataset && (JSON.parse(e.datasets ?? '[]') as string[]).includes(runDataset);
    return !!e.live && (!e.target || e.target === t.name);
  }

  scoreTrace(traceId: string, onlyEvaluator?: string): number {
    const t = this.db.one('SELECT * FROM traces WHERE trace_id = ? AND complete = 1', traceId);
    if (!t) return 0;
    const runDataset = t.run_id ? this.db.one('SELECT dataset_id FROM runs WHERE id = ?', t.run_id)?.dataset_id ?? null : null;
    const done = new Set(this.db.all('SELECT evaluator_id FROM scores WHERE trace_id = ?', traceId).map((r) => r.evaluator_id));
    const evaluators = onlyEvaluator ? this.db.all('SELECT * FROM evaluators WHERE id = ?', onlyEvaluator) : this.db.all('SELECT * FROM evaluators');
    let scored = 0;
    for (const e of evaluators) {
      if (done.has(e.id) || !this.applies(e, t, runDataset)) continue;
      if (e.type === 'decision') {
        if (this.judge.claim(traceId, e.id)) scored++;
        continue;
      }
      const expected = t.item_id ? this.db.one('SELECT expected FROM dataset_items WHERE id = ?', t.item_id)?.expected ?? null : null;
      const r = evaluate(e.type, JSON.parse(e.config), {
        output: t.output ?? '',
        expected,
        durationMs: t.duration_ms ?? 0,
        totalTokens: (t.input_tokens ?? 0) + (t.output_tokens ?? 0),
        tools: JSON.parse(t.tools),
      });
      if (!r) continue; // e.g. needs an expected answer and this trace has none
      const ins = this.db.run(
        "INSERT OR IGNORE INTO scores (trace_id, evaluator_id, passed, value, reason, created_at, status) VALUES (?, ?, ?, ?, ?, ?, 'done')",
        traceId, e.id, r.passed ? 1 : 0, r.value, r.reason, Date.now(),
      );
      scored += Number(ins.changes);
    }
    return scored;
  }

  /** Scores earlier answers this evaluator applies to and hasn't scored yet (newest first). */
  scorePast(evaluatorId: string, limit = 200): number {
    const rows = this.db.all(
      `SELECT t.trace_id FROM traces t WHERE t.complete = 1
         AND NOT EXISTS (SELECT 1 FROM scores s WHERE s.trace_id = t.trace_id AND s.evaluator_id = ?)
       ORDER BY t.started_at DESC LIMIT ?`,
      evaluatorId, limit,
    );
    let n = 0;
    for (const r of rows) n += this.scoreTrace(r.trace_id, evaluatorId);
    return n;
  }

  scoresFor(traceIds: string[]): Map<string, Score[]> {
    const map = new Map<string, Score[]>();
    if (!traceIds.length) return map;
    const rows = this.db.all(
      `SELECT s.*, e.name AS evaluator_name, e.type AS evaluator_type FROM scores s JOIN evaluators e ON e.id = s.evaluator_id
       WHERE s.trace_id IN (${traceIds.map(() => '?').join(',')}) ORDER BY e.created_at`,
      ...traceIds,
    );
    for (const r of rows) {
      const list = map.get(r.trace_id) ?? [];
      list.push({
        evaluatorId: r.evaluator_id, name: r.evaluator_name, kind: r.evaluator_type === 'decision' ? 'decision' : 'check',
        status: r.status, passed: !!r.passed, value: r.value, reason: r.reason,
      });
      map.set(r.trace_id, list);
    }
    return map;
  }
}
