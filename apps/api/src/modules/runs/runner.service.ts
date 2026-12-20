import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { generateText, Output, stepCountIs, tool } from 'ai';
import { z } from 'zod';
import { signatureHeaders } from '../../common/crypto/signature';
import { newId } from '../../common/utils/id';
import { DatabaseService } from '../../database/database.service';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { DatasetsService } from '../datasets/datasets.service';
import { buildZod } from '../datasets/schema/dataset-schema';
import type { ItemTool } from '../datasets/tools/item-tools';
import { openaiModel } from '../settings/openai';
import { SettingsService } from '../settings/settings.service';
import type { FlatSpan } from '../traces/span.types';
import { TracesService } from '../traces/traces.service';

export type AppConfig = { url: string; concurrency?: number };
export type PromptConfig = { model?: string; system?: string; template?: string; useTools?: boolean };
export type StartInput = { mode: 'app' | 'prompt'; name?: string; app?: AppConfig; prompt?: PromptConfig; evaluatorIds?: string[] };

const ROW_TIMEOUT_MS = 180_000;
const TRACE_WAIT_MS = 5_000;

/**
 * Runs a dataset from Ovra itself, two ways:
 *  - app: Ovra calls an endpoint in your app once per row (signed), your real code runs and sends its trace;
 *  - prompt: Ovra calls the model with a prompt you write here (handy for quick prompt or model comparisons).
 * Either way every answer becomes a trace linked to its row, and the evaluators ticked for the dataset score it once.
 */
@Injectable()
export class RunnerService implements OnModuleInit {
  private readonly log = new Logger('Runner');
  private readonly stopped = new Set<string>();

  constructor(
    private readonly db: DatabaseService,
    private readonly datasets: DatasetsService,
    private readonly traces: TracesService,
    private readonly keys: ApiKeysService,
    private readonly settings: SettingsService,
  ) {}

  /** Runs that were going when Ovra stopped can't be resumed: mark them, so nothing waits forever. */
  onModuleInit() {
    const live = this.db.all("SELECT id FROM runs WHERE status = 'running'");
    for (const r of live) {
      this.db.run("UPDATE run_rows SET status = 'skipped', error = 'Ovra restarted during the run' WHERE run_id = ? AND status IN ('pending', 'running')", r.id);
      this.db.run("UPDATE runs SET status = 'stopped', note = 'Ovra restarted during this run.', finished_at = ? WHERE id = ?", Date.now(), r.id);
    }
  }

  /** Evaluators that will score runs of this dataset. */
  private scorers(datasetId: string) {
    return this.db.all('SELECT id, datasets FROM evaluators WHERE enabled = 1').filter((e) => (JSON.parse(e.datasets) as string[]).includes(datasetId));
  }

  /** Ticks or unticks this dataset on evaluators, as chosen in the run dialog. */
  private assign(datasetId: string, chosen: string[]) {
    const want = new Set(chosen);
    for (const e of this.db.all('SELECT id, datasets FROM evaluators')) {
      const list = new Set(JSON.parse(e.datasets) as string[]);
      const has = list.has(datasetId);
      if (want.has(e.id) === has) continue;
      if (want.has(e.id)) list.add(datasetId);
      else list.delete(datasetId);
      this.db.run('UPDATE evaluators SET datasets = ? WHERE id = ?', JSON.stringify([...list]), e.id);
    }
  }

  start(datasetId: string, input: StartInput) {
    const ds = this.db.one('SELECT id, name FROM datasets WHERE id = ?', datasetId);
    if (!ds) throw new NotFoundException();
    const items = this.datasets.items(datasetId);
    if (!items.length) throw new BadRequestException('This dataset has no rows yet.');

    let config: Record<string, unknown>;
    if (input.mode === 'app') {
      const url = String(input.app?.url ?? '').trim();
      if (!/^https?:\/\/[^\s]+$/.test(url)) throw new BadRequestException('Enter the address of your app’s experiment endpoint, like http://localhost:3000/ovra/experiment');
      config = { url, concurrency: clamp(input.app?.concurrency ?? 2, 1, 8) };
    } else if (input.mode === 'prompt') {
      const template = String(input.prompt?.template ?? '').trim() || '{{input}}';
      if (!this.settings.judge().apiKey) throw new BadRequestException('Add an OpenAI key in Settings first. Prompt runs use it to call the model.');
      config = { model: String(input.prompt?.model ?? '').trim() || this.settings.judge().model, system: String(input.prompt?.system ?? ''), template, useTools: input.prompt?.useTools !== false, concurrency: 4 };
    } else {
      throw new BadRequestException('Choose how to run: your app, or a prompt in Ovra.');
    }

    if (input.evaluatorIds) this.assign(datasetId, input.evaluatorIds);
    if (!this.scorers(datasetId).length) throw new BadRequestException('Pick at least one evaluator: a run nobody scores can’t tell you anything.');

    const count = this.db.one('SELECT COUNT(*) AS n FROM runs WHERE dataset_id = ?', datasetId).n;
    const run = { id: newId('run'), name: (input.name ?? '').trim() || `Run ${count + 1}`, createdAt: Date.now() };
    this.db.transaction(() => {
      this.db.run("INSERT INTO runs (id, dataset_id, name, created_at, mode, status, config) VALUES (?, ?, ?, ?, ?, 'running', ?)",
        run.id, datasetId, run.name, run.createdAt, input.mode, JSON.stringify(config));
      for (const i of items) this.db.run("INSERT INTO run_rows (run_id, item_id, status) VALUES (?, ?, 'pending')", run.id, i.id);
      // Remember both the endpoint and the prompt: switching modes in the dialog keeps what you typed last time.
      const prev = JSON.parse(this.db.one('SELECT run_defaults FROM datasets WHERE id = ?', datasetId)?.run_defaults ?? '{}');
      this.db.run('UPDATE datasets SET run_defaults = ? WHERE id = ?', JSON.stringify({ ...prev, mode: input.mode, [input.mode]: config }), datasetId);
    });

    void this.execute(run.id, ds, input.mode, config).catch((e) => this.log.error(`run ${run.id}: ${e?.message ?? e}`));
    return { id: run.id, name: run.name };
  }

  stop(runId: string) {
    const r = this.db.one('SELECT status FROM runs WHERE id = ?', runId);
    if (!r) throw new NotFoundException();
    if (r.status !== 'running') return { ok: true };
    this.stopped.add(runId);
    this.db.run("UPDATE run_rows SET status = 'skipped', error = 'Stopped' WHERE run_id = ? AND status = 'pending'", runId);
    return { ok: true };
  }

  private async execute(runId: string, ds: { id: string; name: string }, mode: string, config: any) {
    const schemas = this.datasets.schemas(ds.id);
    const rows = this.datasets.items(ds.id);
    const queue = rows.map((r, index) => ({ ...r, index }));
    const worker = async () => {
      for (let row = queue.shift(); row; row = queue.shift()) {
        if (this.stopped.has(runId)) return;
        const st = this.db.one('SELECT status FROM run_rows WHERE run_id = ? AND item_id = ?', runId, row.id);
        if (st?.status !== 'pending') continue;
        this.db.run("UPDATE run_rows SET status = 'running', started_at = ? WHERE run_id = ? AND item_id = ?", Date.now(), runId, row.id);
        try {
          if (mode === 'app') await this.callApp(runId, ds, row, schemas, config);
          else await this.callModel(runId, ds, row, schemas, config);
          this.db.run("UPDATE run_rows SET status = 'done', error = NULL, finished_at = ? WHERE run_id = ? AND item_id = ?", Date.now(), runId, row.id);
        } catch (e: any) {
          this.db.run("UPDATE run_rows SET status = 'error', error = ?, finished_at = ? WHERE run_id = ? AND item_id = ?", String(e?.message ?? e).slice(0, 500), Date.now(), runId, row.id);
        }
      }
    };
    await Promise.all(Array.from({ length: config.concurrency ?? 2 }, worker));
    const stopped = this.stopped.delete(runId);
    const failed = this.db.one("SELECT COUNT(*) AS n FROM run_rows WHERE run_id = ? AND status = 'error'", runId).n;
    this.db.run('UPDATE runs SET status = ?, finished_at = ?, note = ? WHERE id = ?',
      stopped ? 'stopped' : 'done', Date.now(), stopped ? 'Stopped before the end.' : failed ? `${failed} ${failed === 1 ? 'row' : 'rows'} failed.` : null, runId);
  }

  // ---------- your app ----------

  private async callApp(runId: string, ds: { id: string; name: string }, row: any, schemas: any, config: AppConfig) {
    const run = this.db.one('SELECT name FROM runs WHERE id = ?', runId);
    const payload = {
      type: 'ovra.experiment.row',
      run: { id: runId, name: run.name },
      dataset: { id: ds.id, name: ds.name },
      item: { id: row.id, index: row.index, input: parseIf(schemas.input.length, row.input), expected: parseIf(schemas.output.length, row.expected) },
    };
    const res = await this.post(config.url, payload, ROW_TIMEOUT_MS);
    if (!res.ok) throw new Error(httpProblem(res.status, res.text));
    const reply = safeJson(res.text) ?? {};
    // The app's own trace is the best evidence. If it didn't send one (or forgot ctx), use the answer it returned.
    const linked = await this.waitForTrace(runId, row.id);
    if (linked) return;
    const output = reply.output ?? (typeof reply === 'string' ? reply : null);
    if (output == null) throw new Error('Your app answered, but no trace arrived and it returned no output. Pass ctx to your AI call (…ctx) or return { output }.');
    this.recordTrace({ runId, itemId: row.id, name: reply.name || ds.name, model: reply.model ?? null, input: row.input, output: str(output), started: res.started, ended: Date.now(), source: 'app' });
  }

  /** Signed POST to the app. Returns status and text; network problems become readable errors. */
  private async post(url: string, payload: unknown, timeout: number) {
    const body = JSON.stringify(payload);
    const keys = this.keys.list().map((k: any) => k.key);
    const started = Date.now();
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': 'Ovra', ...signatureHeaders(body, keys) },
        body,
        signal: AbortSignal.timeout(timeout),
      });
      return { ok: r.ok, status: r.status, text: await r.text(), started };
    } catch (e: any) {
      const code = e?.cause?.code ?? e?.code;
      if (e?.name === 'TimeoutError') throw new Error(`Your app took longer than ${Math.round(timeout / 1000)} s to answer.`);
      if (code === 'ECONNREFUSED') throw new Error('Nothing answers at this address. Is your app running?');
      if (code === 'ENOTFOUND') throw new Error('This host name does not exist.');
      throw new Error(`Could not reach your app: ${e?.cause?.message ?? e?.message ?? e}`);
    }
  }

  private async waitForTrace(runId: string, itemId: string) {
    const until = Date.now() + TRACE_WAIT_MS;
    while (Date.now() < until) {
      if (this.db.one('SELECT 1 AS x FROM traces WHERE run_id = ? AND item_id = ? AND complete = 1', runId, itemId)) return true;
      await new Promise((r) => setTimeout(r, 300));
    }
    return false;
  }

  /** "Test connection": a signed ping, with an answer a person can act on. */
  async ping(url: string) {
    if (!/^https?:\/\/[^\s]+$/.test(String(url ?? ''))) return { ok: false, message: 'Enter a full address, like http://localhost:3000/ovra/experiment' };
    try {
      const r = await this.post(url, { type: 'ovra.ping' }, 10_000);
      const reply = safeJson(r.text);
      if (r.ok && reply?.ok) return { ok: true, message: `Connected${reply.sdk ? ` · ovra-ai-sdk ${reply.sdk}` : ''}` };
      if (r.ok) return { ok: true, message: 'Connected. (The reply does not look like ovra-ai-sdk’s handler; make sure it runs your code per row.)' };
      return { ok: false, message: httpProblem(r.status, r.text) };
    } catch (e: any) {
      return { ok: false, message: e.message };
    }
  }

  // ---------- prompt in Ovra ----------

  private async callModel(runId: string, ds: { id: string; name: string }, row: any, schemas: any, config: Required<PromptConfig>) {
    const user = render(config.template, row.input, schemas.input.length > 0);
    const started = Date.now();
    const structured = schemas.output.length > 0;
    const rowTools: ItemTool[] = config.useTools !== false ? JSON.parse(row.tools ?? '[]') : [];
    const calls = new Map<string, { name: string; input: unknown; output: unknown; mock: string; start: number; end: number }>();

    // The row's tools, answered from its mocks: the model behaves like the agent, no real code runs.
    const tools = Object.fromEntries(
      rowTools.map((t) => [
        t.name,
        tool({
          ...(t.description ? { description: t.description } : {}),
          inputSchema: t.input.length ? buildZod(t.input) : z.object({}).passthrough(),
          execute: async (args: unknown, opts: { toolCallId: string }) => {
            const start = Date.now();
            const { output, mock } = answerFromMocks(t, args);
            calls.set(opts.toolCallId, { name: t.name, input: args, output, mock, start, end: Date.now() });
            return output;
          },
        }),
      ]),
    );

    try {
      const r = await generateText({
        model: openaiModel(this.settings.judge(), config.model),
        ...(config.system.trim() ? { system: config.system } : {}),
        prompt: user,
        ...(rowTools.length ? { tools, stopWhen: stepCountIs(12) } : {}),
        ...(structured ? { output: Output.object({ schema: buildZod(schemas.output) }) } : {}),
        maxRetries: 2,
        abortSignal: AbortSignal.timeout(ROW_TIMEOUT_MS),
      });
      const output = structured ? JSON.stringify(r.output, null, 2) : r.text;
      this.recordTrace({
        runId, itemId: row.id, name: ds.name, model: config.model, system: config.system, input: user, output, started, ended: Date.now(),
        usage: r.totalUsage ?? r.usage, source: 'prompt', steps: r.steps, calls,
      });
    } catch (e: any) {
      const status = e?.statusCode ?? e?.lastError?.statusCode;
      const msg = status === 401 ? 'OpenAI rejected the key (401). Check it in Settings.' : status === 404 ? `Model “${config.model}” was not found (404).` : status === 429 ? 'OpenAI rate limit or quota reached (429).' : String(e?.message ?? e).replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-…');
      this.recordTrace({ runId, itemId: row.id, name: ds.name, model: config.model, system: config.system, input: user, output: null, error: msg, started, ended: Date.now(), source: 'prompt', calls });
      throw new Error(msg);
    }
  }

  /**
   * A trace Ovra writes itself (prompt runs, or apps that only return their answer), in the same
   * OpenTelemetry GenAI shape the AI SDK sends, so the trace page, evaluators and the judge treat it like any other.
   */
  private recordTrace(t: {
    runId: string; itemId: string; name: string; model: string | null; system?: string; input: string; output: string | null; error?: string;
    started: number; ended: number; usage?: { inputTokens?: number; outputTokens?: number }; source: 'app' | 'prompt';
    steps?: any[]; calls?: Map<string, { name: string; input: unknown; output: unknown; mock: string; start: number; end: number }>;
  }) {
    const traceId = randomBytes(16).toString('hex');
    const attributes: Record<string, unknown> = {
      'gen_ai.operation.name': 'invoke_agent',
      'gen_ai.agent.name': t.name,
      'gen_ai.input.messages': JSON.stringify([{ role: 'user', parts: [{ type: 'text', content: t.input }] }]),
      'ai.settings.context.ovraRunId': t.runId,
      'ai.settings.context.ovraItemId': t.itemId,
      'ovra.source': t.source,
    };
    if (t.model) attributes['gen_ai.request.model'] = t.model;
    if (t.system) attributes['gen_ai.system_instructions'] = JSON.stringify([{ type: 'text', content: t.system }]);
    // What the model did, step by step: tool calls, the (mocked) answers, then its final text.
    const messages: any[] = [];
    for (const step of t.steps ?? []) {
      if (!step.toolCalls?.length) continue;
      messages.push({ role: 'assistant', parts: [
        ...(step.text ? [{ type: 'text', content: step.text }] : []),
        ...step.toolCalls.map((c: any) => ({ type: 'tool_call', id: c.toolCallId, name: c.toolName, arguments: c.input })),
      ] });
      messages.push({ role: 'tool', parts: (step.toolResults ?? []).map((res: any) => ({ type: 'tool_call_response', id: res.toolCallId, name: res.toolName, response: res.output })) });
    }
    if (t.output != null) messages.push({ role: 'assistant', parts: [{ type: 'text', content: t.output }] });
    if (messages.length) attributes['gen_ai.output.messages'] = JSON.stringify(messages);
    if (t.usage?.inputTokens != null) attributes['gen_ai.usage.input_tokens'] = t.usage.inputTokens;
    if (t.usage?.outputTokens != null) attributes['gen_ai.usage.output_tokens'] = t.usage.outputTokens;
    const span: FlatSpan = {
      spanId: randomBytes(8).toString('hex'), traceId, parentId: null, name: `invoke_agent ${t.model ?? t.name}`, operation: 'invoke_agent',
      startMs: t.started, endMs: t.ended, status: t.error ? 2 : 0, statusMessage: t.error ?? null, attributes,
    };
    // One execute_tool span per call, so the trace page, "Uses a tool" checks and the judge see them.
    const toolSpans: FlatSpan[] = [...(t.calls?.entries() ?? [])].map(([callId, c]) => ({
      spanId: randomBytes(8).toString('hex'), traceId, parentId: span.spanId, name: `execute_tool ${c.name}`, operation: 'execute_tool',
      startMs: c.start, endMs: Math.max(c.end, c.start + 1), status: c.mock === 'none' ? 2 : 0, statusMessage: c.mock === 'none' ? 'No mocked answer' : null,
      attributes: {
        'gen_ai.operation.name': 'execute_tool', 'gen_ai.tool.name': c.name, 'gen_ai.tool.call.id': callId,
        'gen_ai.tool.call.arguments': JSON.stringify(c.input), 'gen_ai.tool.call.result': JSON.stringify(c.output), 'ovra.mock': c.mock,
      },
    }));
    this.traces.saveSpans([span, ...toolSpans]);
    this.traces.refresh(traceId);
  }
}

// ---------- helpers ----------

/** Canonical JSON (sorted keys), so {a,b} and {b,a} count as the same input. */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as any)[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/**
 * The answer a mocked tool gives: the one written for exactly this input, else the one for any input.
 * Never invents an answer: without a match the model is told there is none.
 */
export function answerFromMocks(t: ItemTool, args: unknown): { output: unknown; mock: 'exact' | 'any' | 'none' } {
  if (!t.mock) return { output: { error: `No answer: mocks are off for ${t.name} in this row.` }, mock: 'none' };
  const exact = t.calls.find((c) => c.input && canon(c.input) === canon(args));
  if (exact) return { output: exact.output, mock: 'exact' };
  const any = t.calls.find((c) => !c.input);
  if (any) return { output: any.output, mock: 'any' };
  return { output: { error: `No recorded answer for ${t.name} with this input.` }, mock: 'none' };
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(n) || lo)));
const str = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2));
const safeJson = (t: string): any => {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};
function parseIf(has: boolean, raw: string) {
  if (!has) return raw;
  return safeJson(raw) ?? raw;
}

/** {{input}} is the whole row; with a schema, {{input.field}} (and deeper paths) pick parts of it. */
export function render(template: string, rawInput: string, hasSchema: boolean) {
  const value = hasSchema ? safeJson(rawInput) ?? rawInput : rawInput;
  return template.replace(/\{\{\s*input((?:\.[A-Za-z_][\w]*)*)\s*\}\}/g, (_m, path: string) => {
    let v: any = value;
    for (const key of path.split('.').filter(Boolean)) v = v?.[key];
    return v == null ? '' : str(v);
  });
}

function httpProblem(status: number, text: string) {
  const detail = String(safeJson(text)?.error ?? safeJson(text)?.message ?? text ?? '').replace(/\s+/g, ' ').trim().slice(0, 160).replace(/\.+$/, '');
  if (status === 401 || status === 403) return `Your app rejected Ovra’s signature (${status}). Its OVRA_API_KEY must be one of the keys in Ovra → Settings.`;
  if (status === 404) return 'Your app is running but has no endpoint at this path (404).';
  if (status === 405) return 'The endpoint exists but does not accept POST (405).';
  return `Your app answered ${status}${detail ? `: ${detail}` : ''}.`;
}
