import { OpenTelemetry } from '@ai-sdk/otel';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { registerTelemetry } from 'ai';

type Options = {
  /** Where Ovra runs. Defaults to OVRA_URL or http://localhost:4600 */
  url?: string;
  /** An API key from Ovra → Settings. Defaults to OVRA_API_KEY */
  apiKey?: string;
};

let sdk: NodeSDK | null = null;
let config: Required<Options> = { url: '', apiKey: '' };

/**
 * One call at startup. After this, every AI SDK 7 call (generateText,
 * streamText, agents, tools) shows up in Ovra.
 */
export function register(options: Options = {}) {
  config = {
    url: (options.url ?? process.env.OVRA_URL ?? 'http://localhost:4600').replace(/\/$/, ''),
    apiKey: options.apiKey ?? process.env.OVRA_API_KEY ?? '',
  };
  if (!config.apiKey) console.warn('[ovra] No API key. Set OVRA_API_KEY or pass { apiKey }.');
  sdk = new NodeSDK({
    serviceName: 'ovra-app',
    traceExporter: new OTLPTraceExporter({
      url: `${config.url}/v1/traces`,
      headers: { Authorization: `Bearer ${config.apiKey}` },
    }),
  });
  sdk.start();
  registerTelemetry(new OpenTelemetry({ runtimeContext: true }));
  return { flush, shutdown };
}

/** The url and key register() is using (for the experiment endpoint). */
export function currentConfig() {
  return config;
}

/** Sends any spans still in memory. Call before a short script exits. */
export async function flush() {
  await (sdk as any)?._tracerProvider?.forceFlush?.();
}

export async function shutdown() {
  await sdk?.shutdown();
  sdk = null;
}

/**
 * Pass this as `runtimeContext` + `telemetry` on your AI SDK call inside a
 * task, so Ovra can link the trace to the dataset item.
 */
export type ExperimentContext = {
  runtimeContext: { ovraRunId: string; ovraItemId: string };
  telemetry: { includeRuntimeContext: { ovraRunId: true; ovraItemId: true } };
};

/**
 * One dataset row. Without a schema, input and expected are plain text.
 * With a schema they arrive as parsed objects; pass the types you expect.
 */
export type Item<I = string, E = string> = { id: string; input: I; expected: E };

/**
 * Runs your code once per dataset item and records the results as a run.
 *
 *   await runExperiment('support-faq', (input, ctx) =>
 *     generateText({ model, prompt: input, ...ctx }));
 *
 *   // A dataset with an input schema:
 *   await runExperiment<{ message: string; email: string }>('tickets', (input, ctx) =>
 *     generateText({ model, prompt: input.message, ...ctx }));
 */
export async function runExperiment<I = string, E = string>(
  dataset: string,
  task: (input: I, ctx: ExperimentContext, item: Item<I, E>) => Promise<unknown>,
  options: { name?: string; concurrency?: number } = {},
) {
  if (!sdk) throw new Error('[ovra] Call register() before runExperiment().');
  const res = await fetch(`${config.url}/v1/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({ dataset, name: options.name }),
  });
  if (!res.ok) throw new Error(`[ovra] Could not start the run: ${res.status} ${await res.text()}`);
  const run = (await res.json()) as { runId: string; name: string; items: Item<I, E>[] };

  const queue = [...run.items];
  let failed = 0;
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const ctx: ExperimentContext = {
        runtimeContext: { ovraRunId: run.runId, ovraItemId: item.id },
        telemetry: { includeRuntimeContext: { ovraRunId: true, ovraItemId: true } },
      };
      try {
        await task(item.input, ctx, item);
      } catch (e) {
        failed++;
        console.warn(`[ovra] item ${item.id} failed:`, (e as Error).message);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, options.concurrency ?? 4) }, worker));
  await flush();
  const link = `${config.url}/runs/${run.runId}`;
  console.log(`[ovra] ${run.name}: ${run.items.length - failed}/${run.items.length} items ran → ${link}`);
  return { runId: run.runId, url: link };
}

export { experimentHandler, experimentMiddleware, verifySignature } from './experiment-handler';
export type { ExperimentRequest, ExperimentTask } from './experiment-handler';
