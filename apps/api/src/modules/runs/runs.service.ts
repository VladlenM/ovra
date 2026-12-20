import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { verdict, Verdict } from './compare';
import { newId } from '../../common/utils/id';
import { DatabaseService } from '../../database/database.service';
import { DatasetsService } from '../datasets/datasets.service';
import { TracesService } from '../traces/traces.service';

/** Experiment runs: one pass of an app over a dataset, linked to its traces. */
@Injectable()
export class RunsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly datasets: DatasetsService,
    private readonly traces: TracesService,
  ) {}

  /** Called by `runExperiment()` in the SDK: creates a run and returns the rows to execute. */
  start(dataset: string, name?: string) {
    const ds = this.datasets.findByNameOrId(dataset);
    if (!ds) throw new NotFoundException(`No dataset called “${dataset}”.`);
    const count = this.db.one('SELECT COUNT(*) AS n FROM runs WHERE dataset_id = ?', ds.id).n;
    const schemas = this.datasets.schemas(ds.id);
    const run = { id: newId('run'), name: name || `Run ${count + 1}`, createdAt: Date.now() };
    this.db.run('INSERT INTO runs (id, dataset_id, name, created_at) VALUES (?, ?, ?, ?)', run.id, ds.id, run.name, run.createdAt);
    return {
      runId: run.id,
      name: run.name,
      dataset: ds.name,
      items: this.datasets.items(ds.id).map((i) => ({ id: i.id, input: parseIf(schemas.input.length, i.input), expected: parseIf(schemas.output.length, i.expected) })),
    };
  }

  listForDataset(datasetId: string) {
    return this.db
      .all('SELECT id, name, created_at AS createdAt FROM runs WHERE dataset_id = ? ORDER BY created_at DESC', datasetId)
      .map((r) => ({ ...r, ...this.stats(r.id) }));
  }

  detail(runId: string) {
    const run = this.db.one('SELECT id, name, dataset_id AS datasetId, created_at AS createdAt FROM runs WHERE id = ?', runId);
    if (!run) throw new NotFoundException();
    const byItem = this.traces.byRun(runId);
    return {
      ...run,
      ...this.stats(runId),
      rows: this.datasets.items(run.datasetId).map((i) => ({ itemId: i.id, input: i.input, expected: i.expected, trace: byItem.get(i.id) ?? null })),
    };
  }

  /** Two runs of one dataset, side by side: what changed, row by row, and per evaluator. */
  compare(aId: string, bId: string) {
    const run = (id: string) => this.db.one('SELECT id, name, dataset_id AS datasetId, created_at AS createdAt FROM runs WHERE id = ?', id);
    const a = run(aId);
    const b = run(bId);
    if (!a || !b) throw new NotFoundException('One of the runs is gone.');
    if (a.datasetId !== b.datasetId) throw new BadRequestException('Only runs of the same dataset can be compared.');
    const ds = this.db.one('SELECT id, name FROM datasets WHERE id = ?', a.datasetId);
    const ta = this.traces.byRun(a.id);
    const tb = this.traces.byRun(b.id);

    const counts: Record<Verdict, number> = { better: 0, worse: 0, mixed: 0, reworded: 0, same: 0, missing: 0 };
    const rows = this.datasets.items(a.datasetId).map((i) => {
      const x = ta.get(i.id) ?? null;
      const y = tb.get(i.id) ?? null;
      const v = verdict(x, y);
      counts[v.verdict]++;
      return { itemId: i.id, input: i.input, expected: i.expected, a: x, b: y, verdict: v.verdict, flipped: v.flipped };
    });

    // Per evaluator: pass rate in A and in B, over answers both runs have a finished score for.
    const evaluators = this.db.all(
      `SELECT DISTINCT e.id, e.name, e.type FROM done_scores s JOIN traces t ON t.trace_id = s.trace_id JOIN evaluators e ON e.id = s.evaluator_id
       WHERE t.run_id IN (?, ?) ORDER BY e.created_at`, a.id, b.id,
    ).map((e) => {
      const side = (m: Map<string, any>) => {
        const list = [...m.values()].flatMap((t) => t.scores.filter((s: any) => s.evaluatorId === e.id && s.status === 'done'));
        return { n: list.length, passed: list.filter((s: any) => s.passed).length };
      };
      return { id: e.id, name: e.name, kind: e.type === 'decision' ? 'decision' : 'check', a: side(ta), b: side(tb) };
    });

    const side = (r: any, m: Map<string, any>) => {
      const list = [...m.values()];
      const avg = (f: (t: any) => number) => (list.length ? list.reduce((acc, t) => acc + f(t), 0) / list.length : null);
      return {
        ...r,
        items: list.length,
        errors: list.filter((t) => t.status === 'error').length,
        avgMs: avg((t) => t.durationMs ?? 0),
        avgTokens: avg((t) => (t.inputTokens ?? 0) + (t.outputTokens ?? 0)),
        pending: list.reduce((acc, t) => acc + t.scores.filter((s: any) => s.status === 'pending').length, 0),
      };
    };

    return { dataset: ds, a: side(a, ta), b: side(b, tb), evaluators, counts, rows };
  }

  remove(runId: string) {
    this.traces.remove(this.db.all('SELECT trace_id FROM traces WHERE run_id = ?', runId).map((t) => t.trace_id));
    this.db.run('DELETE FROM runs WHERE id = ?', runId);
  }

  private stats(runId: string) {
    const t = this.db.one(
      `SELECT COUNT(*) AS traces, AVG(duration_ms) AS avgMs, SUM(COALESCE(input_tokens,0)+COALESCE(output_tokens,0)) AS tokens,
              SUM(status = 'error') AS errors FROM traces WHERE run_id = ?`, runId,
    );
    const s = this.db.one(
      'SELECT COUNT(*) AS n, SUM(s.passed) AS passed FROM done_scores s JOIN traces t ON t.trace_id = s.trace_id WHERE t.run_id = ?', runId,
    );
    const perEvaluator = this.db.all(
      `SELECT e.id, e.name, COUNT(*) AS n, SUM(s.passed) AS passed FROM done_scores s
       JOIN traces t ON t.trace_id = s.trace_id JOIN evaluators e ON e.id = s.evaluator_id
       WHERE t.run_id = ? GROUP BY e.id ORDER BY e.created_at`, runId,
    );
    return { traces: t.traces, avgMs: t.avgMs, tokens: t.tokens ?? 0, errors: t.errors ?? 0, checks: s.n, passed: s.passed ?? 0, perEvaluator };
  }
}

/** With a schema, rows are JSON objects: hand them to the task already parsed. */
function parseIf(hasSchema: number, raw: string): unknown {
  if (!hasSchema) return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}
