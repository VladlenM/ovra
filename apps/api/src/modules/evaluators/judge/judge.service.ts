import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import { DatabaseService } from '../../../database/database.service';
import { SettingsService } from '../../settings/settings.service';
import { buildTranscript, shorten } from './transcript';

const Verdict = z.object({
  decision: z.boolean().describe('true = yes, false = no'),
  reason: z.string().describe('One or two short sentences with the evidence'),
});

const SYSTEM = `You evaluate one response of an AI application.
You get what the AI received (instructions and conversation), everything it did (tool calls and their results), its final answer, and sometimes the expected answer.
Answer exactly one yes/no question about that response: decision true means yes, false means no.
Judge only what the question asks, using the transcript as evidence. If the transcript does not show enough to say yes, answer no and say what is missing.
Give the reason in one or two short sentences, in English, pointing to the evidence.`;

export type Verdict = z.infer<typeof Verdict>;

/**
 * The AI judge behind "Decision" evaluators: asks a model one yes/no question about a response.
 * Work goes through a small queue, so a burst of traces never floods the provider,
 * and every (trace, evaluator) pair is judged once: the score row is claimed before the call.
 */
@Injectable()
export class JudgeService implements OnModuleInit {
  private readonly log = new Logger('Judge');
  private queue: { traceId: string; evaluatorId: string }[] = [];
  private running = 0;
  private readonly concurrency = 2;

  constructor(private readonly db: DatabaseService, private readonly settings: SettingsService) {}

  onModuleInit() {
    // Pending work from before a restart, and answers that waited for a key once one is saved.
    for (const r of this.db.all("SELECT trace_id, evaluator_id FROM scores WHERE status = 'pending'")) this.push(r.trace_id, r.evaluator_id);
    this.settings.onJudgeChange(() => this.retry("status = 'waiting'"));
  }

  /** Claims the score row for this pair and queues the call. Returns false if it was already judged or claimed. */
  claim(traceId: string, evaluatorId: string): boolean {
    const ready = !!this.settings.judge().apiKey;
    const r = this.db.run(
      'INSERT OR IGNORE INTO scores (trace_id, evaluator_id, passed, value, reason, created_at, status) VALUES (?, ?, 0, 0, ?, ?, ?)',
      traceId, evaluatorId, ready ? 'Judging…' : 'Add an OpenAI key in Settings to judge this answer.', Date.now(), ready ? 'pending' : 'waiting',
    );
    if (!r.changes) return false;
    if (ready) this.push(traceId, evaluatorId);
    return true;
  }

  /** Puts failed or waiting answers back in the queue. */
  retry(where: string, ...params: unknown[]) {
    if (!this.settings.judge().apiKey) return 0;
    const rows = this.db.all(`SELECT trace_id, evaluator_id FROM scores WHERE ${where}`, ...params);
    for (const r of rows) {
      this.db.run("UPDATE scores SET status = 'pending', reason = 'Judging…' WHERE trace_id = ? AND evaluator_id = ?", r.trace_id, r.evaluator_id);
      this.push(r.trace_id, r.evaluator_id);
    }
    return rows.length;
  }

  private push(traceId: string, evaluatorId: string) {
    this.queue.push({ traceId, evaluatorId });
    this.pump();
  }

  private pump() {
    while (this.running < this.concurrency && this.queue.length) {
      const job = this.queue.shift()!;
      this.running++;
      this.work(job.traceId, job.evaluatorId).finally(() => {
        this.running--;
        this.pump();
      });
    }
  }

  private async work(traceId: string, evaluatorId: string) {
    const e = this.db.one('SELECT * FROM evaluators WHERE id = ?', evaluatorId);
    const t = this.db.one('SELECT trace_id, output, item_id FROM traces WHERE trace_id = ?', traceId);
    if (!e || !t) return; // deleted meanwhile; the score row went with it
    const save = (status: string, passed: boolean, reason: string) =>
      this.db.run('UPDATE scores SET status = ?, passed = ?, value = ?, reason = ?, created_at = ? WHERE trace_id = ? AND evaluator_id = ?',
        status, passed ? 1 : 0, passed ? 1 : 0, reason, Date.now(), traceId, evaluatorId);
    try {
      const v = await this.decide(String(JSON.parse(e.config).question ?? ''), this.transcriptOf(traceId, t.item_id, t.output));
      save('done', v.decision, v.reason);
    } catch (err) {
      const msg = friendlyError(err);
      if (msg.waiting) save('waiting', false, msg.text);
      else save('error', false, msg.text);
      this.log.warn(`${evaluatorId} on ${traceId}: ${msg.text}`);
    }
  }

  transcriptOf(traceId: string, itemId?: string | null, output?: string | null) {
    const spans = this.db.all('SELECT span_id, parent_id, operation, start_ms, attributes FROM spans WHERE trace_id = ?', traceId);
    const expected = itemId ? this.db.one('SELECT expected FROM dataset_items WHERE id = ?', itemId)?.expected ?? null : null;
    return buildTranscript({ spans, expected, fallbackOutput: output });
  }

  /** One yes/no question about a transcript. Throws when the judge can't be reached. */
  async decide(question: string, transcript: string): Promise<Verdict> {
    if (!question.trim()) throw new Error('This evaluator has no question.');
    const s = this.settings.judge();
    if (!s.apiKey) throw Object.assign(new Error('Add an OpenAI key in Settings to judge this answer.'), { waiting: true });
    const provider = createOpenAI({ apiKey: s.apiKey, ...(s.baseUrl ? { baseURL: s.baseUrl } : {}) });
    const { output } = await generateText({
      model: provider.chat(s.model),
      output: Output.object({ schema: Verdict }),
      system: SYSTEM,
      prompt: `Question: ${question.trim()}\n\n${transcript}`,
      maxRetries: 2,
      abortSignal: AbortSignal.timeout(90_000),
    });
    return { decision: !!output.decision, reason: shorten(String(output.reason ?? '').trim() || (output.decision ? 'Yes.' : 'No.'), 600) };
  }
}

/** Short, safe messages for the UI. Never includes the key. */
function friendlyError(err: unknown): { text: string; waiting?: boolean } {
  const e = err as any;
  if (e?.waiting) return { text: e.message, waiting: true };
  const status = e?.statusCode ?? e?.lastError?.statusCode ?? e?.cause?.statusCode;
  if (status === 401) return { text: 'OpenAI rejected the key (401). Check it in Settings.', waiting: true };
  if (status === 404) return { text: 'The judge model was not found (404). Check the model name in Settings.' };
  if (status === 429) return { text: 'OpenAI rate limit or quota reached (429). Retry later.' };
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return { text: 'The judge took too long to answer.' };
  const text = String(e?.message ?? e).replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-…');
  return { text: `The judge failed: ${text.slice(0, 200)}` };
}
