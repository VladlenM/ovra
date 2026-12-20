import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { DatasetsService } from '../datasets/datasets.service';
import { EvaluatorsService } from '../evaluators/evaluators.service';

/** Numbers for the header cards and sidebar. Live traffic only; experiment runs are excluded. */
@Injectable()
export class OverviewService {
  constructor(
    private readonly db: DatabaseService,
    private readonly keys: ApiKeysService,
    private readonly datasets: DatasetsService,
    private readonly evaluators: EvaluatorsService,
  ) {}

  get() {
    const since = Date.now() - 24 * 3600 * 1000;
    const totals = this.db.one(
      `SELECT COUNT(*) AS traces, SUM(status = 'error') AS errors, AVG(duration_ms) AS avgMs,
              SUM(COALESCE(input_tokens,0) + COALESCE(output_tokens,0)) AS tokens
       FROM traces WHERE started_at > ? AND run_id IS NULL`, since,
    );
    const scores = this.db.one(
      'SELECT COUNT(*) AS n, SUM(s.passed) AS passed FROM done_scores s JOIN traces t ON t.trace_id = s.trace_id WHERE t.started_at > ? AND t.run_id IS NULL', since,
    );
    return {
      everReceived: !!this.db.one('SELECT 1 AS x FROM traces LIMIT 1'),
      last24h: { ...totals, scored: scores.n, passed: scores.passed ?? 0 },
      firstKey: this.keys.firstKey(),
      counts: { datasets: this.datasets.count(), evaluators: this.evaluators.count() },
    };
  }

  /** Light stats for the dashboard: last 7 days of live traffic, plus recent runs. */
  dashboard() {
    const day = 24 * 3600 * 1000;
    const since = Date.now() - 7 * day;
    const totals = this.db.one(
      `SELECT COUNT(*) AS traces, COALESCE(SUM(status = 'error'), 0) AS errors, AVG(duration_ms) AS avgMs,
              COALESCE(SUM(COALESCE(input_tokens,0) + COALESCE(output_tokens,0)), 0) AS tokens
       FROM traces WHERE started_at > ? AND run_id IS NULL`, since,
    );
    const checks = this.db.one(
      `SELECT COUNT(*) AS n, COALESCE(SUM(s.passed), 0) AS passed FROM done_scores s JOIN traces t ON t.trace_id = s.trace_id
       WHERE t.started_at > ? AND t.run_id IS NULL`, since,
    );

    // One bucket per local day, oldest first, so the chart always has 7 bars.
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const days = Array.from({ length: 7 }, (_, i) => {
      const from = start.getTime() - (6 - i) * day;
      const r = this.db.one(
        `SELECT COUNT(*) AS traces, COALESCE(SUM(status = 'error'), 0) AS errors FROM traces
         WHERE run_id IS NULL AND started_at >= ? AND started_at < ?`, from, from + day,
      );
      const f = this.db.one(
        `SELECT COUNT(DISTINCT s.trace_id) AS failed FROM done_scores s JOIN traces t ON t.trace_id = s.trace_id
         WHERE s.passed = 0 AND t.run_id IS NULL AND t.started_at >= ? AND t.started_at < ?`, from, from + day,
      );
      return { date: from, traces: r.traces, errors: r.errors, failed: f.failed };
    });

    const agents = this.db.all(
      `SELECT t.name, COUNT(*) AS traces, AVG(t.duration_ms) AS avgMs,
              (SELECT COUNT(*) FROM done_scores s JOIN traces x ON x.trace_id = s.trace_id WHERE x.name = t.name AND x.run_id IS NULL AND x.started_at > ?) AS checks,
              (SELECT COALESCE(SUM(s.passed),0) FROM done_scores s JOIN traces x ON x.trace_id = s.trace_id WHERE x.name = t.name AND x.run_id IS NULL AND x.started_at > ?) AS passed
       FROM traces t WHERE t.run_id IS NULL AND t.started_at > ? GROUP BY t.name ORDER BY traces DESC LIMIT 6`,
      since, since, since,
    );

    const failures = this.db.all(
      `SELECT t.trace_id AS traceId, t.name, t.input, t.status, t.started_at AS startedAt,
              (SELECT GROUP_CONCAT(e.name, ', ') FROM done_scores s JOIN evaluators e ON e.id = s.evaluator_id
               WHERE s.trace_id = t.trace_id AND s.passed = 0) AS failedChecks
       FROM traces t WHERE t.run_id IS NULL AND (t.status = 'error' OR EXISTS
         (SELECT 1 FROM done_scores s WHERE s.trace_id = t.trace_id AND s.passed = 0))
       ORDER BY t.started_at DESC LIMIT 5`,
    );

    const runs = this.db.all(
      `SELECT r.id, r.name, r.created_at AS createdAt, d.name AS dataset, d.id AS datasetId,
              (SELECT COUNT(*) FROM done_scores s JOIN traces t ON t.trace_id = s.trace_id WHERE t.run_id = r.id) AS checks,
              (SELECT COALESCE(SUM(s.passed),0) FROM done_scores s JOIN traces t ON t.trace_id = s.trace_id WHERE t.run_id = r.id) AS passed
       FROM runs r JOIN datasets d ON d.id = r.dataset_id ORDER BY r.created_at DESC LIMIT 4`,
    );

    return {
      everReceived: !!this.db.one('SELECT 1 AS x FROM traces LIMIT 1'),
      firstKey: this.keys.firstKey(),
      week: { ...totals, checks: checks.n, passed: checks.passed },
      days,
      agents,
      evaluators: this.evaluators.list().filter((e) => e.enabled),
      failures,
      runs,
      counts: { datasets: this.datasets.count(), evaluators: this.evaluators.count() },
    };
  }
}
