<p align="center">
  <a href="https://github.com/VladlenM/ovra"><img src="https://raw.githubusercontent.com/VladlenM/ovra/main/docs/banner.png" alt="Ovra: see, test and score what your AI SDK app does" width="100%"></a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/ovra-ai-sdk"><img src="https://img.shields.io/npm/v/ovra-ai-sdk?color=0a84ff&label=npm" alt="npm version"></a>
  <a href="https://github.com/VladlenM/ovra"><img src="https://img.shields.io/github/stars/VladlenM/ovra?style=flat&color=bf5af2" alt="GitHub stars"></a>
  <img src="https://img.shields.io/badge/AI%20SDK-7-000?logo=vercel" alt="Vercel AI SDK 7">
  <img src="https://img.shields.io/badge/license-MIT-30d158" alt="MIT license">
</p>

# ovra-ai-sdk

**One line to trace your [Vercel AI SDK 7](https://ai-sdk.dev) app in [Ovra](https://github.com/VladlenM/ovra)**: a tiny, self-hosted place to see every model call and tool call, score the answers, and test prompt changes against datasets. No cloud, no account: Ovra runs on your machine or your server with one command.

```ts
import { register } from 'ovra-ai-sdk';

register(); // every generateText, streamText, agent and tool call is now traced
```

## Why

- 🔍 **See what really happened.** Each call as a conversation and a timeline: messages, tool calls, tokens, latency, errors.
- ✅ **Score every answer, once.** Ask an AI judge a yes/no question about each answer, or use a fixed check (contains, JSON, length, tool used, matches expected, response time, token budget).
- 🧪 **Change prompts without guessing.** Keep datasets of real questions, run your code over them, and compare two runs: what got better, what broke.
- 🪶 **Small on purpose.** One process, one SQLite file. No ClickHouse, Postgres or Redis.

<p align="center">
  <img src="https://raw.githubusercontent.com/VladlenM/ovra/main/docs/trace.png" alt="A trace in Ovra" width="100%">
</p>

## Quick start

**1. Run Ovra** (one time, needs Node.js 22.13+ or Docker):

```bash
git clone https://github.com/VladlenM/ovra.git && cd ovra
npm install && npm run dev        # or: docker compose up -d
```

**2. Add the package to your app:**

```bash
npm install ovra-ai-sdk
```

**3. Put the address and key in your app's `.env`** (Ovra shows both on its **Settings** page):

```bash
OVRA_URL=http://localhost:4600
OVRA_API_KEY=ov_...
```

**4. Call `register()` once at startup**, before the first AI call. Done.

Give calls a name to filter them and target evaluators:

```ts
await generateText({ model, prompt, telemetry: { functionId: 'support-bot' } });
```

<details>
<summary><b>Next.js</b></summary>

```ts
// instrumentation.ts (next to package.json)
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    (await import('ovra-ai-sdk')).register();
  }
}
```

If Next.js complains about the package, add `serverExternalPackages: ['ovra-ai-sdk']` to `next.config`.
</details>

## Experiments

Run a dataset against your real code and compare runs. Two ways:

**From Ovra (Run experiment → Your app).** Add one endpoint; Ovra calls it once per dataset row:

```ts
import { experimentMiddleware } from 'ovra-ai-sdk';

// Express / Node (keep it out of production)
app.post('/ovra/experiment', experimentMiddleware((input, ctx) =>
  generateText({ model, prompt: input, ...ctx }),
));
```

```ts
// Next.js: app/ovra/experiment/route.ts
import { experimentHandler } from 'ovra-ai-sdk';
export const POST = experimentHandler((input, ctx) => generateText({ model, prompt: input, ...ctx }));
```

Requests are signed with your Ovra API key and checked against `OVRA_API_KEY`; anything else gets 401. `ctx` links the trace to the row; the handler flushes the trace before it answers.

**From a script (or CI):**

```ts
import { register, runExperiment } from 'ovra-ai-sdk';

register();

await runExperiment('support-faq', (input, ctx) =>
  generateText({ model, prompt: input, ...ctx }),
  { name: 'Shorter system prompt' },
);
// [ovra] Shorter system prompt: 20/20 items ran → http://localhost:4600/runs/run_…
```

Each row runs once and its trace is linked to the row through `ctx`, so evaluators can compare the answer with the expected one. Datasets with a schema hand you typed objects: `runExperiment<{ message: string }>(...)`, `experimentMiddleware<{ message: string }>(...)`.

<p align="center">
  <img src="https://raw.githubusercontent.com/VladlenM/ovra/main/docs/run.png" alt="An experiment run in Ovra" width="100%">
</p>

## API

| | |
|---|---|
| `register({ url?, apiKey? })` | Starts sending traces. Defaults to `OVRA_URL` (or `http://localhost:4600`) and `OVRA_API_KEY`. |
| `flush()` | Sends spans still in memory. Call it at the end of short scripts. |
| `shutdown()` | Flushes and stops. |
| `runExperiment(dataset, task, { name?, concurrency? })` | Runs `task` over a dataset and records a run. |
| `experimentMiddleware(task, { apiKey? })` | Express / Node endpoint for “Run experiment → Your app”. |
| `experimentHandler(task, { apiKey? })` | The same for Web `Request` / `Response` (Next.js, Hono, Bun). |
| `verifySignature(body, timestamp, signature, apiKey)` | Checks an Ovra request yourself, if you write your own endpoint. |

Built on the official [`@ai-sdk/otel`](https://www.npmjs.com/package/@ai-sdk/otel) integration and OpenTelemetry. Already have your own OpenTelemetry setup? Point any OTLP/HTTP JSON exporter at `POST /v1/traces` with `Authorization: Bearer <key>`.

Needs Node.js 20+ and `ai` 7. [MIT](https://github.com/VladlenM/ovra/blob/main/LICENSE) · [GitHub](https://github.com/VladlenM/ovra) · [Issues](https://github.com/VladlenM/ovra/issues)
