# Ovra

**A small, self-hosted place to see, test and score what your AI app does.**

Ovra collects traces from apps built with the [Vercel AI SDK 7](https://ai-sdk.dev), shows every model call and tool call in plain language, and scores the answers with simple evaluators. You keep a few datasets of questions you care about, run your app against them, and see whether a prompt change made things better or worse.

It does three things and tries to do them well:

- **Traces.** Every `generateText`, `streamText`, agent step and tool call, as a conversation and a timeline.
- **Evaluators.** Deterministic checks (contains, pattern, JSON, length, response time, token budget, tool used, matches the expected answer) that score live traffic and experiment runs. No model calls, no extra cost.
- **Datasets and runs.** Inputs with expected answers. Type them, paste a CSV, or send a real trace to a dataset in one click. Run your code against a dataset and compare runs.

Everything runs in one container with a SQLite file. One command to start, no ClickHouse, no Postgres, no account.

![Dashboard](docs/dashboard.png)

## Quick start

You need [Docker](https://www.docker.com/products/docker-desktop/). That's all.

```bash
git clone https://github.com/<you>/ovra.git
cd ovra
docker compose up -d
```

Open http://localhost:4600. The dashboard greets you with your API key and the code to connect an app; once traces arrive it switches to a 7-day overview. Your data lives in a Docker volume (`ovra-data`), so it survives restarts and upgrades.

Want to see it with data first?

```bash
docker exec ovra npm run demo
```

The demo is a small support agent with a tool. It uses a scripted mock model, so it needs no OpenAI key.

Useful commands:

```bash
docker compose logs -f              # see what it's doing
docker compose down                 # stop (data is kept)
git pull && docker compose up -d --build   # update to the latest version
```

<details>
<summary>Run without Docker</summary>

Requires Node.js 22.13 or newer.

```bash
npm install            # once
cp .env.example .env   # optional: change the port or pin an API key
npm run dev            # API + UI with live reload → http://localhost:5173
```

For a production-style single process on :4600: `npm run build && npm start`. Data goes to `./data/ovra.db`. For the demo: `npm run demo`.
</details>

## Connect your app

```bash
npm install /path/to/ovra/packages/ai-sdk
```

Put the URL and key in your app's `.env` (the dashboard shows both; the key stays masked on screen and **Copy** copies the real one):

```bash
OVRA_URL=http://localhost:4600
OVRA_API_KEY=ov_...
```

```ts
// instrumentation.ts — run once at startup
import { register } from '@ovra/ai-sdk';

register(); // reads OVRA_URL and OVRA_API_KEY from the environment
```

Node 22 loads `.env` with `node --env-file=.env`; Next.js and Vite read it on their own.

That's it. AI SDK 7 calls are traced from now on. Give calls a name so you can filter and target evaluators:

```ts
await generateText({ model, prompt, telemetry: { functionId: 'support-bot' } });
```

Under the hood `register()` sets up OpenTelemetry with the official [`@ai-sdk/otel`](https://www.npmjs.com/package/@ai-sdk/otel) integration and an OTLP/HTTP exporter. If you already have your own OpenTelemetry setup, skip the package and point any OTLP/HTTP **JSON** exporter at `POST /v1/traces` with `Authorization: Bearer <key>`.

![A trace](docs/trace.png)

## Run an experiment

```ts
import { register, runExperiment } from '@ovra/ai-sdk';

register();

await runExperiment('support-faq', (input, ctx) =>
  generateText({ model, prompt: input, ...ctx }),
  { name: 'Shorter system prompt' },
);
```

`runExperiment` asks Ovra for the dataset, runs your function once per row (4 at a time), and tags each trace with its row. Evaluators that compare against the expected answer use that link. Open the dataset's **Runs** tab to compare runs.

![A run](docs/run.png)

### Dataset schemas

Rows are plain text by default. If your app takes structured input, open the dataset's **Schema** tab and add fields: type a name, pick a type from the searchable list (text, number, email, date, one of a list, list of text, JSON and a few more), and Ovra writes the zod for you:

```ts
z.object({
  message: z.string(),
  email: z.email(),
  plan: z.enum(["free", "pro"]).optional(),
})
```

Copy it into your code, or use the expected-output schema with `generateObject`. Rows then get a small form per field, and any row that doesn't match is marked with the reason. In experiments the row arrives already parsed:

```ts
await runExperiment<{ message: string; email: string }>('tickets', (input, ctx) =>
  generateText({ model, prompt: input.message, ...ctx }),
);
```

![Dataset schema](docs/schema.png)

## Evaluators

| Check | What passes |
|---|---|
| Contains text / Does not contain | The answer includes, or never includes, some text |
| Matches pattern | A regular expression matches |
| Valid JSON | The answer parses as JSON |
| Length | Character count is within a range |
| Response time | The whole call finished under a limit |
| Token budget | Input + output tokens stay under a budget |
| Uses a tool | The agent called a given tool |
| Matches expected / Includes expected / Similar to expected | Compared with the dataset's expected answer (experiments only) |

Each evaluator can target one agent (`functionId`) or all of them, and can score live traffic or only experiment runs. The editor has a "Try it" box that scores a sample answer while you type.

![New evaluator](docs/evaluator.png)

## Hosting

Ovra is one container (one Node process) plus one SQLite file. Anything that can run a Docker container and keep a volume between restarts will do.

- **Your laptop.** `docker compose up -d`, done.
- **A small VPS** (Hetzner, DigitalOcean, Lightsail). Run it with `pm2` or systemd behind Caddy or Nginx for HTTPS.
- **Render, Railway, Fly.io.** Deploy the Dockerfile and attach a persistent disk at `/data`.
- **Google Cloud Run.** Works with the Dockerfile, but its filesystem is not persistent. Mount a volume (Cloud Storage FUSE or Filestore) at `/data`, keep it to one instance, or use a platform with a real disk.

Settings: `PORT` (default 4600), `OVRA_DB` (default `/data/ovra.db` in Docker), `OVRA_API_KEY` (optional: use this exact key instead of a generated one, so your app and Ovra can share it through one `.env`). All settings are validated with zod when Ovra starts; a bad value stops it with a message naming the variable. To use another port, change the left side of `ports` in `docker-compose.yml`, for example `"8080:4600"`.

**Security note.** The web UI has no login. It is meant for your machine or a private network. If you expose it to the internet, put it behind something that asks for a password (an auth proxy, Cloudflare Access, Tailscale). The ingest endpoint always requires an API key.

## How it works

```
your app ──(AI SDK 7 + @ai-sdk/otel)──► OTLP/HTTP JSON ──► /v1/traces
                                                             │
                                      spans ─► SQLite ─► trace summary ─► evaluators ─► scores
                                                             │
                                                React UI ◄── /api
```

AI SDK 7 emits spans that follow the OpenTelemetry GenAI conventions (`invoke_agent`, `chat`, `execute_tool`, with `gen_ai.input.messages`, `gen_ai.output.messages`, token usage and so on). Ovra stores the spans, builds one summary row per trace, and scores it when the root span arrives.

## Architecture

Ovra is a small monorepo with npm workspaces.

```
apps/
  api/                  NestJS server (modular architecture)
    src/
      main.ts           bootstrap; serves the built web app in production
      app.module.ts     wires the feature modules together
      config.ts         settings from the environment
      database/         DatabaseModule (global): node:sqlite + schema
      common/           cross-cutting code: ApiKeyGuard, id helper
      modules/
        ingest/         POST /v1/traces: OTLP/JSON parser → spans
        traces/         trace summaries, list and detail
        evaluators/     checks registry, CRUD, ScoringService
        datasets/       datasets and their rows
        runs/           experiment runs (+ POST /v1/runs for the SDK)
        api-keys/       keys for apps that send data
        overview/       dashboard and sidebar numbers
  web/                  React + Vite (feature-based, Bulletproof React style)
    src/
      app/              App (routes) and layout
      features/
        dashboard/      welcome, setup guide, 7-day stats
        traces/         list, detail, GenAI span helpers
        datasets/       list, editor, import, runs table
        runs/           run detail
        evaluators/     list and editor
        settings/       API keys and connect guide
      components/       shared UI (ui/, icons, StatCard, ConnectSteps)
      lib/              api client, formatting
      styles/           global CSS (light and dark)
packages/
  ai-sdk/               @ovra/ai-sdk: register() and runExperiment()
examples/
  agent/                demo support agent
```

Each server module follows the usual NestJS pattern: a `*.controller.ts` for HTTP, a `*.service.ts` for logic, and a `*.module.ts` that declares what it needs and exports. Dependencies only point one way: `ingest → traces → evaluators`, `runs → traces + datasets`. In the web app, features never import from each other; shared pieces live in `components/` and `lib/`, and imports use the `@/` alias.

## What it is not

Ovra is deliberately small. Compared with platforms like Langfuse or Braintrust it has no LLM-as-judge, no prompt management, no user accounts or teams, no cost tracking, and SQLite is not built for millions of traces a day. If you need those, use one of them. If you want to see what your agent did and catch regressions before you ship, this might be enough.

## License

MIT
