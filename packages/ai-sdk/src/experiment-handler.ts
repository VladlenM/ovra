import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ExperimentContext, Item } from './index';
import { currentConfig, flush } from './index';

/** What Ovra sends for each dataset row when you press "Run experiment → Your app". */
export type ExperimentRequest<I = unknown, E = unknown> = {
  type: 'ovra.experiment.row';
  run: { id: string; name: string };
  dataset: { id: string; name: string };
  item: Item<I, E> & { index: number };
};

export type ExperimentTask<I, E> = (input: I, ctx: ExperimentContext, item: Item<I, E>, request: ExperimentRequest<I, E>) => Promise<unknown>;

type HandlerOptions = {
  /** The Ovra API key requests are signed with. Defaults to OVRA_API_KEY. */
  apiKey?: string;
};

const SDK_VERSION = '0.2.0';
const MAX_AGE_S = 300;

/** Checks Ovra's signature: HMAC-SHA256 of `${timestamp}.${body}` with your Ovra API key, at most 5 minutes old. */
export function verifySignature(body: string, timestamp: string | null, header: string | null, apiKey: string): boolean {
  if (!timestamp || !header || !apiKey) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > MAX_AGE_S) return false;
  const expected = Buffer.from(createHmac('sha256', apiKey).update(`${timestamp}.${body}`).digest('hex'));
  return header.split(',').some((part) => {
    const sig = Buffer.from(part.trim().replace(/^v1=/, ''));
    return sig.length === expected.length && timingSafeEqual(sig, expected);
  });
}

/** Whatever the task returned, as the answer text Ovra can fall back on. */
function answerOf(result: unknown): string | undefined {
  if (result == null) return undefined;
  if (typeof result === 'string') return result;
  const r = result as any;
  if (typeof r.text === 'string') return r.text; // generateText / agent results
  if (r.output !== undefined) return typeof r.output === 'string' ? r.output : JSON.stringify(r.output);
  if (r.object !== undefined) return JSON.stringify(r.object);
  return JSON.stringify(result);
}

async function handle<I, E>(body: string, headers: (name: string) => string | null, task: ExperimentTask<I, E>, options: HandlerOptions) {
  const apiKey = options.apiKey || currentConfig().apiKey || process.env.OVRA_API_KEY || '';
  if (!apiKey) return { status: 500, json: { error: 'OVRA_API_KEY is not set in this app.' } };
  if (!verifySignature(body, headers('x-ovra-timestamp'), headers('x-ovra-signature'), apiKey)) {
    return { status: 401, json: { error: 'Bad or missing Ovra signature.' } };
  }
  let req: any;
  try {
    req = JSON.parse(body);
  } catch {
    return { status: 400, json: { error: 'Body is not JSON.' } };
  }
  if (req?.type === 'ovra.ping') return { status: 200, json: { ok: true, sdk: SDK_VERSION } };
  if (req?.type !== 'ovra.experiment.row') return { status: 400, json: { error: 'Unknown request type.' } };

  const ctx: ExperimentContext = {
    runtimeContext: { ovraRunId: req.run.id, ovraItemId: req.item.id },
    telemetry: { includeRuntimeContext: { ovraRunId: true, ovraItemId: true } },
  };
  try {
    const result = await task(req.item.input, ctx, req.item, req);
    await flush(); // the trace reaches Ovra before the reply does
    return { status: 200, json: { ok: true, output: answerOf(result) } };
  } catch (e) {
    await flush();
    return { status: 500, json: { error: (e as Error)?.message ?? String(e) } };
  }
}

/**
 * An endpoint for "Run experiment → Your app" in Ovra, for frameworks with Web Requests
 * (Next.js route handlers, Hono, Bun, Remix…):
 *
 *   // app/ovra/experiment/route.ts
 *   export const POST = experimentHandler((input, ctx) =>
 *     generateText({ model, prompt: input, ...ctx }));
 *
 * Ovra signs every request with your Ovra API key; requests without a valid signature get 401.
 */
export function experimentHandler<I = any, E = any>(task: ExperimentTask<I, E>, options: HandlerOptions = {}) {
  return async (request: Request): Promise<Response> => {
    const out = await handle(await request.text(), (n) => request.headers.get(n), task, options);
    return new Response(JSON.stringify(out.json), { status: out.status, headers: { 'content-type': 'application/json' } });
  };
}

/**
 * The same for Express, Fastify (via middie) or plain node:http:
 *
 *   app.post('/ovra/experiment', experimentMiddleware((input, ctx) =>
 *     generateText({ model, prompt: input, ...ctx })));
 *
 * Works whether or not express.json() already parsed the body.
 */
export function experimentMiddleware<I = any, E = any>(task: ExperimentTask<I, E>, options: HandlerOptions = {}) {
  return async (req: any, res: any) => {
    let body: string;
    if (typeof req.rawBody === 'string' || Buffer.isBuffer(req.rawBody)) body = req.rawBody.toString();
    else if (req.body !== undefined && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) body = JSON.stringify(req.body);
    else if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) body = req.body.toString();
    else {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.from(c));
      body = Buffer.concat(chunks).toString();
    }
    const header = (n: string) => {
      const v = req.headers?.[n];
      return Array.isArray(v) ? v.join(',') : (v ?? null);
    };
    const out = await handle(body, header, task, options);
    res.statusCode = out.status;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(out.json));
  };
}
