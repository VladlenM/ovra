import { BadRequestException, Injectable } from '@nestjs/common';
import { newId } from '../../common/utils/id';
import { DatabaseService } from '../../database/database.service';
import { CHECKS, evaluate } from './checks/checks';
import { ScoringService } from './scoring.service';

export type EvaluatorInput = { name?: string; type?: string; config?: any; target?: string; live?: boolean; enabled?: boolean };

@Injectable()
export class EvaluatorsService {
  constructor(private readonly db: DatabaseService, private readonly scoring: ScoringService) {}

  types() {
    return Object.entries(CHECKS).map(([type, c]) => ({ type, label: c.label, description: c.description, needsExpected: !!c.needsExpected, fields: c.fields }));
  }

  list() {
    return this.db
      .all(
        `SELECT e.*, (SELECT COUNT(*) FROM scores s WHERE s.evaluator_id = e.id) AS scored,
                (SELECT SUM(passed) FROM scores s WHERE s.evaluator_id = e.id) AS passed
         FROM evaluators e ORDER BY e.created_at`,
      )
      .map((e) => ({
        id: e.id, name: e.name, type: e.type, config: JSON.parse(e.config), target: e.target,
        live: !!e.live, enabled: !!e.enabled, scored: e.scored, passed: e.passed ?? 0,
      }));
  }

  create(input: EvaluatorInput) {
    if (!input.type || !CHECKS[input.type]) throw new BadRequestException('Unknown evaluator type.');
    const e = { id: newId('ev'), name: (input.name || CHECKS[input.type].label).trim() };
    this.db.run(
      'INSERT INTO evaluators (id, name, type, config, target, live, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
      e.id, e.name, input.type, JSON.stringify(input.config ?? {}), input.target ?? '', input.live === false ? 0 : 1, Date.now(),
    );
    this.scoring.rescoreRecent();
    return e;
  }

  update(id: string, input: EvaluatorInput) {
    if (input.name !== undefined) this.db.run('UPDATE evaluators SET name = ? WHERE id = ?', input.name, id);
    if (input.config !== undefined) this.db.run('UPDATE evaluators SET config = ? WHERE id = ?', JSON.stringify(input.config), id);
    if (input.target !== undefined) this.db.run('UPDATE evaluators SET target = ? WHERE id = ?', input.target, id);
    if (input.live !== undefined) this.db.run('UPDATE evaluators SET live = ? WHERE id = ?', input.live ? 1 : 0, id);
    if (input.enabled !== undefined) this.db.run('UPDATE evaluators SET enabled = ? WHERE id = ?', input.enabled ? 1 : 0, id);
    this.db.run('DELETE FROM scores WHERE evaluator_id = ?', id);
    this.scoring.rescoreRecent();
  }

  remove(id: string) {
    this.db.run('DELETE FROM evaluators WHERE id = ?', id);
  }

  count(): number {
    return this.db.one('SELECT COUNT(*) AS n FROM evaluators').n;
  }

  /** Try a check on a sample answer before saving it. */
  preview(type: string, config: any, output: string, expected?: string) {
    const r = evaluate(type, config ?? {}, { output: output ?? '', expected: expected || null, durationMs: 0, totalTokens: 0, tools: [] });
    return r ?? { passed: false, value: 0, reason: 'This check needs an expected answer.' };
  }
}
