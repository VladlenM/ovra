import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { newId } from '../../common/utils/id';
import { DatabaseService } from '../../database/database.service';
import { CHECKS, evaluate } from './checks/checks';
import { JudgeService } from './judge/judge.service';
import { ScoringService } from './scoring.service';

export type EvaluatorInput = {
  name?: string;
  type?: string;
  config?: any;
  /** Live traffic: score incoming traces (optionally only one agent / functionId). */
  live?: boolean;
  target?: string;
  /** Experiment runs: score runs of these datasets. */
  datasets?: string[];
  enabled?: boolean;
};

const DECISION = {
  type: 'decision',
  kind: 'decision' as const,
  label: 'Decision',
  description: 'An AI judge answers one yes/no question about each response, with a short reason.',
  needsExpected: false,
  fields: [{ key: 'question', label: 'Question', type: 'textarea' as const, placeholder: 'Did the agent generate at least one article and finish with a clear summary?' }],
};

@Injectable()
export class EvaluatorsService {
  constructor(private readonly db: DatabaseService, private readonly scoring: ScoringService, private readonly judge: JudgeService) {}

  /** Both kinds share one shape: what to judge (fields) and what it applies to. */
  types() {
    return [
      DECISION,
      ...Object.entries(CHECKS).map(([type, c]) => ({ type, kind: 'check' as const, label: c.label, description: c.description, needsExpected: !!c.needsExpected, fields: c.fields })),
    ];
  }

  private validate(type: string, config: any) {
    if (type !== 'decision' && !CHECKS[type]) throw new BadRequestException('Unknown evaluator type.');
    if (type === 'decision' && !String(config?.question ?? '').trim()) throw new BadRequestException('Write the yes/no question the judge should answer.');
  }

  private datasetIds(ids: unknown): string[] {
    if (!Array.isArray(ids)) return [];
    const known = new Set(this.db.all('SELECT id FROM datasets').map((d) => d.id));
    return [...new Set(ids.map(String))].filter((id) => known.has(id));
  }

  list() {
    return this.db
      .all(
        `SELECT e.*,
           (SELECT COUNT(*) FROM scores s WHERE s.evaluator_id = e.id AND s.status = 'done') AS scored,
           (SELECT COALESCE(SUM(passed), 0) FROM scores s WHERE s.evaluator_id = e.id AND s.status = 'done') AS passed,
           (SELECT COUNT(*) FROM scores s WHERE s.evaluator_id = e.id AND s.status = 'pending') AS pending,
           (SELECT COUNT(*) FROM scores s WHERE s.evaluator_id = e.id AND s.status = 'waiting') AS waiting,
           (SELECT COUNT(*) FROM scores s WHERE s.evaluator_id = e.id AND s.status = 'error') AS failed
         FROM evaluators e ORDER BY e.created_at`,
      )
      .map((e) => this.view(e));
  }

  private view(e: any) {
    return {
      id: e.id, name: e.name, type: e.type, kind: e.type === 'decision' ? 'decision' : 'check', config: JSON.parse(e.config),
      live: !!e.live, target: e.target, datasets: JSON.parse(e.datasets ?? '[]'), enabled: !!e.enabled,
      scored: e.scored ?? 0, passed: e.passed ?? 0, pending: e.pending ?? 0, waiting: e.waiting ?? 0, failed: e.failed ?? 0,
    };
  }

  create(input: EvaluatorInput) {
    const type = String(input.type ?? '');
    this.validate(type, input.config);
    const label = type === 'decision' ? DECISION.label : CHECKS[type].label;
    const e = { id: newId('ev'), name: (input.name || label).trim() };
    this.db.run(
      'INSERT INTO evaluators (id, name, type, config, target, live, datasets, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)',
      e.id, e.name, type, JSON.stringify(input.config ?? {}), input.target ?? '', input.live === false ? 0 : 1,
      JSON.stringify(this.datasetIds(input.datasets)), Date.now(),
    );
    // New evaluators score new answers. Earlier ones only on request (scorePast), so nothing is judged twice or by surprise.
    return e;
  }

  /** Changes apply to answers scored from now on; existing scores stay as they were. */
  update(id: string, input: EvaluatorInput) {
    const cur = this.db.one('SELECT * FROM evaluators WHERE id = ?', id);
    if (!cur) throw new NotFoundException();
    if (input.config !== undefined) this.validate(cur.type, input.config);
    if (input.name !== undefined) this.db.run('UPDATE evaluators SET name = ? WHERE id = ?', input.name.trim() || cur.name, id);
    if (input.config !== undefined) this.db.run('UPDATE evaluators SET config = ? WHERE id = ?', JSON.stringify(input.config), id);
    if (input.target !== undefined) this.db.run('UPDATE evaluators SET target = ? WHERE id = ?', input.target, id);
    if (input.live !== undefined) this.db.run('UPDATE evaluators SET live = ? WHERE id = ?', input.live ? 1 : 0, id);
    if (input.datasets !== undefined) this.db.run('UPDATE evaluators SET datasets = ? WHERE id = ?', JSON.stringify(this.datasetIds(input.datasets)), id);
    if (input.enabled !== undefined) this.db.run('UPDATE evaluators SET enabled = ? WHERE id = ?', input.enabled ? 1 : 0, id);
  }

  remove(id: string) {
    this.db.run('DELETE FROM evaluators WHERE id = ?', id);
  }

  scorePast(id: string, limit?: number) {
    if (!this.db.one('SELECT 1 FROM evaluators WHERE id = ?', id)) throw new NotFoundException();
    return { scored: this.scoring.scorePast(id, Math.min(Math.max(Number(limit) || 200, 1), 1000)) };
  }

  retryFailed(id: string) {
    return { retried: this.judge.retry("evaluator_id = ? AND status IN ('error', 'waiting')", id) };
  }

  /** A tiny real call, so Settings can say whether the key and model work. */
  async testJudge() {
    try {
      const v = await this.judge.decide('Is the arithmetic in the answer correct?', '## What the AI did and answered\n[assistant] 2 + 2 = 4');
      return { ok: true, decision: v.decision, reason: v.reason };
    } catch (err: any) {
      return { ok: false, message: String(err?.message ?? err).replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-…').slice(0, 300), status: err?.statusCode ?? err?.lastError?.statusCode ?? null };
    }
  }

  count(): number {
    return this.db.one('SELECT COUNT(*) AS n FROM evaluators').n;
  }

  /**
   * Try an evaluator before saving it: on a real trace (both kinds) or on pasted text (checks).
   * Nothing is stored.
   */
  async preview(b: { type: string; config?: any; output?: string; expected?: string; traceId?: string }) {
    const t = b.traceId ? this.db.one('SELECT * FROM traces WHERE trace_id = ?', b.traceId) : null;
    if (b.traceId && !t) throw new NotFoundException('That trace is gone.');
    const expected = b.expected || (t?.item_id ? this.db.one('SELECT expected FROM dataset_items WHERE id = ?', t.item_id)?.expected : null) || null;
    if (b.type === 'decision') {
      const transcript = t ? this.judge.transcriptOf(t.trace_id, t.item_id, t.output) : `## What the AI did and answered\n[assistant] ${b.output ?? ''}${expected ? `\n\n## Expected answer (from the dataset)\n${expected}` : ''}`;
      try {
        const v = await this.judge.decide(String(b.config?.question ?? ''), transcript);
        return { passed: v.decision, reason: v.reason };
      } catch (err: any) {
        return { passed: false, reason: err?.message ?? 'The judge failed.', error: true };
      }
    }
    if (!CHECKS[b.type]) throw new BadRequestException('Unknown evaluator type.');
    const r = evaluate(b.type, b.config ?? {}, t
      ? { output: t.output ?? '', expected, durationMs: t.duration_ms ?? 0, totalTokens: (t.input_tokens ?? 0) + (t.output_tokens ?? 0), tools: JSON.parse(t.tools) }
      : { output: b.output ?? '', expected, durationMs: 0, totalTokens: 0, tools: [] });
    return r ?? { passed: false, reason: 'This check needs an expected answer, so it only runs on dataset runs.', error: true };
  }
}
