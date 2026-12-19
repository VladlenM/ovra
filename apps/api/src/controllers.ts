import {
  BadRequestException, Body, CanActivate, Controller, Delete, ExecutionContext, Get, HttpCode, Injectable,
  NotFoundException, Param, Patch, Post, Query, Req, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { all, id, one, run, tx } from './db';
import { CHECKS, evaluate } from './evaluators';
import { flatten } from './otlp';
import { checkKey, createKey, ingest, rescore, scoresFor, spansOf, traceRow } from './store';

/* ------------------------------ auth for apps that send data ------------------------------ */

@Injectable()
class ApiKeyGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization ?? '';
    const key = header.startsWith('Bearer ') ? header.slice(7) : (req.headers['x-ovra-key'] as string);
    if (!checkKey(key)) throw new UnauthorizedException('Missing or unknown Ovra API key.');
    return true;
  }
}

const datasetItems = (datasetId: string) =>
  all('SELECT id, input, expected, notes, source_trace_id, position FROM dataset_items WHERE dataset_id = ? ORDER BY position', datasetId);

/* ------------------------------ /v1: OTLP + SDK ------------------------------ */

@Controller('v1')
@UseGuards(ApiKeyGuard)
export class IngestController {
  @Post('traces')
  @HttpCode(200)
  traces(@Req() req: Request, @Body() body: any) {
    const type = String(req.headers['content-type'] ?? '');
    if (type.includes('protobuf')) {
      throw new BadRequestException('Ovra accepts OTLP over HTTP/JSON. Use @opentelemetry/exporter-trace-otlp-http.');
    }
    const n = ingest(flatten(body));
    return { partialSuccess: {}, traces: n };
  }

  /** Used by runExperiment(): creates a run and returns the items to execute. */
  @Post('runs')
  startRun(@Body() body: { dataset: string; name?: string }) {
    const ds = one('SELECT * FROM datasets WHERE name = ? OR id = ?', body.dataset, body.dataset);
    if (!ds) throw new NotFoundException(`No dataset called “${body.dataset}”.`);
    const count = one('SELECT COUNT(*) AS n FROM runs WHERE dataset_id = ?', ds.id).n;
    const r = { id: id('run'), name: body.name || `Run ${count + 1}`, createdAt: Date.now() };
    run('INSERT INTO runs (id, dataset_id, name, created_at) VALUES (?, ?, ?, ?)', r.id, ds.id, r.name, r.createdAt);
    return { runId: r.id, name: r.name, dataset: ds.name, items: datasetItems(ds.id).map((i) => ({ id: i.id, input: i.input, expected: i.expected })) };
  }
}

/* ------------------------------ /api: the web app ------------------------------ */

@Controller('api')
export class AppController {
  @Get('overview')
  overview() {
    const day = Date.now() - 24 * 3600 * 1000;
    const totals = one(
      `SELECT COUNT(*) AS traces, SUM(status = 'error') AS errors, AVG(duration_ms) AS avgMs,
              SUM(COALESCE(input_tokens,0) + COALESCE(output_tokens,0)) AS tokens
       FROM traces WHERE started_at > ? AND run_id IS NULL`, day,
    );
    const scores = one(
      `SELECT COUNT(*) AS n, SUM(s.passed) AS passed FROM scores s JOIN traces t ON t.trace_id = s.trace_id WHERE t.started_at > ? AND t.run_id IS NULL`, day,
    );
    return {
      everReceived: !!one('SELECT 1 AS x FROM traces LIMIT 1'),
      last24h: { ...totals, scored: scores.n, passed: scores.passed ?? 0 },
      firstKey: one('SELECT key FROM api_keys ORDER BY created_at LIMIT 1')?.key ?? null,
      counts: {
        datasets: one('SELECT COUNT(*) AS n FROM datasets').n,
        evaluators: one('SELECT COUNT(*) AS n FROM evaluators').n,
      },
    };
  }

  /* traces */

  @Get('traces')
  traces(@Query() q: { search?: string; name?: string; status?: string; limit?: string; before?: string; scope?: string }) {
    const where: string[] = [];
    const params: any[] = [];
    if (q.scope !== 'all') where.push('run_id IS NULL');
    if (q.name) (where.push('name = ?'), params.push(q.name));
    if (q.status === 'error' || q.status === 'ok') (where.push('status = ?'), params.push(q.status));
    if (q.before) (where.push('started_at < ?'), params.push(Number(q.before)));
    if (q.search) (where.push('(input LIKE ? OR output LIKE ? OR trace_id = ?)'), params.push(`%${q.search}%`, `%${q.search}%`, q.search));
    const limit = Math.min(Number(q.limit ?? 50), 200);
    const rows = all(
      `SELECT * FROM traces ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY started_at DESC LIMIT ?`, ...params, limit,
    );
    const scores = scoresFor(rows.map((r) => r.trace_id));
    let list = rows.map((r) => traceRow(r, scores.get(r.trace_id)));
    if (q.status === 'failed') list = list.filter((t) => t.scores.some((s: any) => !s.passed));
    return list;
  }

  @Get('trace-names')
  names() {
    return all('SELECT name, COUNT(*) AS n FROM traces WHERE run_id IS NULL GROUP BY name ORDER BY n DESC').map((r) => r.name);
  }

  @Get('traces/:id')
  trace(@Param('id') traceId: string) {
    const r = one('SELECT * FROM traces WHERE trace_id = ?', traceId);
    if (!r) throw new NotFoundException();
    const item = r.item_id ? one('SELECT expected FROM dataset_items WHERE id = ?', r.item_id) : null;
    return { ...traceRow(r, scoresFor([traceId]).get(traceId)), expected: item?.expected ?? null, spans: spansOf(traceId) };
  }

  @Delete('traces/:id')
  deleteTrace(@Param('id') traceId: string) {
    tx(() => {
      run('DELETE FROM spans WHERE trace_id = ?', traceId);
      run('DELETE FROM traces WHERE trace_id = ?', traceId);
    });
    return { ok: true };
  }

  /* keys */

  @Get('keys')
  keys() {
    return all('SELECT id, name, key, created_at AS createdAt, last_used_at AS lastUsedAt FROM api_keys ORDER BY created_at');
  }

  @Post('keys')
  newKey(@Body() b: { name?: string }) {
    return createKey(b.name ?? '');
  }

  @Delete('keys/:id')
  deleteKey(@Param('id') keyId: string) {
    run('DELETE FROM api_keys WHERE id = ?', keyId);
    return { ok: true };
  }

  /* datasets */

  @Get('datasets')
  datasets() {
    return all(
      `SELECT d.id, d.name, d.description, d.created_at AS createdAt,
        (SELECT COUNT(*) FROM dataset_items i WHERE i.dataset_id = d.id) AS items,
        (SELECT COUNT(*) FROM runs r WHERE r.dataset_id = d.id) AS runs
       FROM datasets d ORDER BY d.created_at DESC`,
    );
  }

  @Post('datasets')
  createDataset(@Body() b: { name: string; description?: string }) {
    const name = (b.name ?? '').trim();
    if (!name) throw new BadRequestException('Give the dataset a name.');
    if (one('SELECT 1 AS x FROM datasets WHERE name = ?', name)) throw new BadRequestException('A dataset with this name already exists.');
    const d = { id: id('ds'), name, description: b.description ?? '', createdAt: Date.now() };
    run('INSERT INTO datasets (id, name, description, created_at) VALUES (?, ?, ?, ?)', d.id, d.name, d.description, d.createdAt);
    return d;
  }

  @Get('datasets/:id')
  dataset(@Param('id') dsId: string) {
    const d = one('SELECT id, name, description, created_at AS createdAt FROM datasets WHERE id = ?', dsId);
    if (!d) throw new NotFoundException();
    return { ...d, items: datasetItems(dsId).map((i) => ({ id: i.id, input: i.input, expected: i.expected, notes: i.notes, sourceTraceId: i.source_trace_id })) };
  }

  @Patch('datasets/:id')
  updateDataset(@Param('id') dsId: string, @Body() b: { name?: string; description?: string }) {
    if (b.name !== undefined) run('UPDATE datasets SET name = ? WHERE id = ?', b.name.trim(), dsId);
    if (b.description !== undefined) run('UPDATE datasets SET description = ? WHERE id = ?', b.description, dsId);
    return { ok: true };
  }

  @Delete('datasets/:id')
  deleteDataset(@Param('id') dsId: string) {
    run('DELETE FROM datasets WHERE id = ?', dsId);
    return { ok: true };
  }

  /** Adds one item or many: { items: [{ input, expected, notes }] } or { traceId }. */
  @Post('datasets/:id/items')
  addItems(@Param('id') dsId: string, @Body() b: { items?: { input: string; expected?: string; notes?: string }[]; traceId?: string }) {
    if (!one('SELECT 1 AS x FROM datasets WHERE id = ?', dsId)) throw new NotFoundException();
    let items = b.items ?? [];
    if (b.traceId) {
      const t = one('SELECT input, output FROM traces WHERE trace_id = ?', b.traceId);
      if (!t) throw new NotFoundException('Trace not found.');
      items = [{ input: t.input ?? '', expected: t.output ?? '', notes: '' }];
    }
    let pos = one('SELECT COALESCE(MAX(position), 0) AS p FROM dataset_items WHERE dataset_id = ?', dsId).p;
    const created = tx(() =>
      items
        .filter((i) => String(i.input ?? '').trim())
        .map((i) => {
          const row = { id: id('item'), input: String(i.input), expected: String(i.expected ?? ''), notes: String(i.notes ?? '') };
          run(
            'INSERT INTO dataset_items (id, dataset_id, input, expected, notes, source_trace_id, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            row.id, dsId, row.input, row.expected, row.notes, b.traceId ?? null, ++pos, Date.now(),
          );
          return row;
        }),
    );
    return { added: created.length, items: created };
  }

  @Patch('items/:id')
  updateItem(@Param('id') itemId: string, @Body() b: { input?: string; expected?: string; notes?: string }) {
    for (const k of ['input', 'expected', 'notes'] as const) {
      if (b[k] !== undefined) run(`UPDATE dataset_items SET ${k} = ? WHERE id = ?`, b[k], itemId);
    }
    return { ok: true };
  }

  @Delete('items/:id')
  deleteItem(@Param('id') itemId: string) {
    run('DELETE FROM dataset_items WHERE id = ?', itemId);
    return { ok: true };
  }

  /* evaluators */

  @Get('evaluator-types')
  types() {
    return Object.entries(CHECKS).map(([type, c]) => ({ type, label: c.label, description: c.description, needsExpected: !!c.needsExpected, fields: c.fields }));
  }

  @Get('evaluators')
  evaluators() {
    return all(
      `SELECT e.*, (SELECT COUNT(*) FROM scores s WHERE s.evaluator_id = e.id) AS scored,
              (SELECT SUM(passed) FROM scores s WHERE s.evaluator_id = e.id) AS passed
       FROM evaluators e ORDER BY e.created_at`,
    ).map((e) => ({
      id: e.id, name: e.name, type: e.type, config: JSON.parse(e.config), target: e.target,
      live: !!e.live, enabled: !!e.enabled, scored: e.scored, passed: e.passed ?? 0,
    }));
  }

  @Post('evaluators')
  createEvaluator(@Body() b: { name: string; type: string; config?: any; target?: string; live?: boolean }) {
    if (!CHECKS[b.type]) throw new BadRequestException('Unknown evaluator type.');
    const e = { id: id('ev'), name: (b.name || CHECKS[b.type].label).trim() };
    run(
      'INSERT INTO evaluators (id, name, type, config, target, live, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
      e.id, e.name, b.type, JSON.stringify(b.config ?? {}), b.target ?? '', b.live === false ? 0 : 1, Date.now(),
    );
    rescore();
    return e;
  }

  @Patch('evaluators/:id')
  updateEvaluator(@Param('id') evId: string, @Body() b: { name?: string; config?: any; target?: string; live?: boolean; enabled?: boolean }) {
    if (b.name !== undefined) run('UPDATE evaluators SET name = ? WHERE id = ?', b.name, evId);
    if (b.config !== undefined) run('UPDATE evaluators SET config = ? WHERE id = ?', JSON.stringify(b.config), evId);
    if (b.target !== undefined) run('UPDATE evaluators SET target = ? WHERE id = ?', b.target, evId);
    if (b.live !== undefined) run('UPDATE evaluators SET live = ? WHERE id = ?', b.live ? 1 : 0, evId);
    if (b.enabled !== undefined) run('UPDATE evaluators SET enabled = ? WHERE id = ?', b.enabled ? 1 : 0, evId);
    run('DELETE FROM scores WHERE evaluator_id = ?', evId);
    rescore();
    return { ok: true };
  }

  @Delete('evaluators/:id')
  deleteEvaluator(@Param('id') evId: string) {
    run('DELETE FROM evaluators WHERE id = ?', evId);
    return { ok: true };
  }

  /** Try an evaluator on a sample answer before saving it. */
  @Post('evaluators/preview')
  preview(@Body() b: { type: string; config?: any; output: string; expected?: string }) {
    const r = evaluate(b.type, b.config ?? {}, { output: b.output ?? '', expected: b.expected || null, durationMs: 0, totalTokens: 0, tools: [] });
    return r ?? { passed: false, value: 0, reason: 'This check needs an expected answer.' };
  }

  /* experiment runs */

  @Get('datasets/:id/runs')
  runs(@Param('id') dsId: string) {
    return all('SELECT id, name, created_at AS createdAt FROM runs WHERE dataset_id = ? ORDER BY created_at DESC', dsId).map((r) => ({
      ...r,
      ...runStats(r.id),
    }));
  }

  @Get('runs/:id')
  runDetail(@Param('id') runId: string) {
    const r = one('SELECT id, name, dataset_id AS datasetId, created_at AS createdAt FROM runs WHERE id = ?', runId);
    if (!r) throw new NotFoundException();
    const traces = all('SELECT * FROM traces WHERE run_id = ?', runId);
    const scores = scoresFor(traces.map((t) => t.trace_id));
    const byItem = new Map(traces.map((t) => [t.item_id, traceRow(t, scores.get(t.trace_id))]));
    return {
      ...r,
      ...runStats(runId),
      rows: datasetItems(r.datasetId).map((i) => ({ itemId: i.id, input: i.input, expected: i.expected, trace: byItem.get(i.id) ?? null })),
    };
  }

  @Delete('runs/:id')
  deleteRun(@Param('id') runId: string) {
    tx(() => {
      for (const t of all('SELECT trace_id FROM traces WHERE run_id = ?', runId)) {
        run('DELETE FROM spans WHERE trace_id = ?', t.trace_id);
        run('DELETE FROM traces WHERE trace_id = ?', t.trace_id);
      }
      run('DELETE FROM runs WHERE id = ?', runId);
    });
    return { ok: true };
  }
}

function runStats(runId: string) {
  const t = one(
    `SELECT COUNT(*) AS traces, AVG(duration_ms) AS avgMs, SUM(COALESCE(input_tokens,0)+COALESCE(output_tokens,0)) AS tokens,
            SUM(status = 'error') AS errors FROM traces WHERE run_id = ?`, runId,
  );
  const s = one(
    `SELECT COUNT(*) AS n, SUM(s.passed) AS passed FROM scores s JOIN traces t ON t.trace_id = s.trace_id WHERE t.run_id = ?`, runId,
  );
  const perEvaluator = all(
    `SELECT e.id, e.name, COUNT(*) AS n, SUM(s.passed) AS passed FROM scores s
     JOIN traces t ON t.trace_id = s.trace_id JOIN evaluators e ON e.id = s.evaluator_id
     WHERE t.run_id = ? GROUP BY e.id ORDER BY e.created_at`, runId,
  );
  return { traces: t.traces, avgMs: t.avgMs, tokens: t.tokens ?? 0, errors: t.errors ?? 0, checks: s.n, passed: s.passed ?? 0, perEvaluator };
}
