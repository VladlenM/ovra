# Ovra

**A small, self-hosted place to see, test and score what your AI app does.**

Ovra collects traces from apps built with the [Vercel AI SDK 7](https://ai-sdk.dev), shows every model call and tool call in plain language, and scores the answers with simple evaluators. You keep a few datasets of questions you care about, run your app against them, and see whether a prompt change made things better or worse.

It does three things and tries to do them well:

- **Traces.** Every `generateText`, `streamText`, agent step and tool call, as a conversation and a timeline.
- **Evaluators.** Deterministic checks (contains, pattern, JSON, length, response time, token budget, tool used, matches the expected answer) that score live traffic and experiment runs. No model calls, no extra cost.
- **Datasets and runs.** Inputs with expected answers. Type them, paste a CSV, or send a real trace to a dataset in one click. Run your code against a dataset and compare runs.

Everything runs in one container with a SQLite file. One command to start, no ClickHouse, no Postgres, no account.

![Dashboard](docs/dashboard.png)

## Getting started

Five steps, about ten minutes. You type a few commands into a terminal; nothing else is needed.

> **What is a terminal?** On a Mac, open **Terminal** (press ⌘ Space, type "Terminal", press Enter). On Windows, open **PowerShell** from the Start menu. You type a command, press Enter, and wait until it finishes.

### 1. Install Node.js (once)

Ovra runs on Node.js 22.13 or newer. Check what you have:

```bash
node -v
```

If you see `v22.13.0` or higher (for example `v24.1.0`), go on. If you see an older number or "command not found", download the **LTS** version from [nodejs.org](https://nodejs.org), install it like any app, close the terminal, open a new one, and run `node -v` again.

### 2. Download Ovra

```bash
git clone https://github.com/<you>/ovra.git
cd ovra
```

No git? On the GitHub page click **Code → Download ZIP**, unzip it, then in the terminal type `cd ` (with a space), drag the unzipped `ovra` folder into the terminal window, and press Enter.

Every command below is typed inside this `ovra` folder.

### 3. Install and start

```bash
npm install
```

This downloads what Ovra needs. It runs once and takes about a minute. Then:

```bash
npm run dev
```

Your browser opens Ovra by itself (at http://localhost:5173). The first page explains what Ovra is and how to connect an app.

Leave this terminal window open: Ovra runs as long as it is open. To stop Ovra, click into the window and press **Ctrl + C**. To start it again later, run `npm run dev` again; your data is kept in the `data` folder.

Want to look around with example data first? Open a **second** terminal window, go to the `ovra` folder, and run `npm run demo`. It uses a pretend model, so it needs no OpenAI key.

### 4. Connect your app

Your app must use the [Vercel AI SDK 7](https://ai-sdk.dev) (the `ai` package, version 7). While Ovra is running, open a **second** terminal window, go to the `ovra` folder, and run:

```bash
npm run connect -- /path/to/your-app
```

Replace `/path/to/your-app` with the folder of your app, the one that has its `package.json`. Tip: type `npm run connect -- ` (with a space at the end) and drag your app's folder into the terminal window.

This one command:

- installs the small `@ovra/ai-sdk` package into your app,
- adds two lines to your app's `.env` file: `OVRA_URL` (where Ovra runs) and `OVRA_API_KEY` (the key your app uses to send traces to Ovra). Ovra created the key for you; you can also see it on the **Connect & keys** page.

It changes nothing else in your app. It ends with "One step left".

### 5. Add one line to your app

Call `register()` once when your app starts, **before** any AI call.

**A Node.js script or server** (for example `index.js`): put this at the very top of the file that starts your app:

```js
import { register } from '@ovra/ai-sdk';
register();
```

and start the app with its `.env` loaded: `node --env-file=.env index.js`. If your app already loads `.env` (for example with `dotenv`), start it the way you always do.

**Next.js**: create a file `instrumentation.ts` next to `package.json`:

```ts
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const ovra = await import('@ovra/ai-sdk');
    ovra.register();
  }
}
```

Next.js reads `.env` on its own. If it complains about the package, add `serverExternalPackages: ['@ovra/ai-sdk']` to `next.config`.

Now use your app as usual. Each AI call shows up on the **Traces** page within a few seconds. To tell your features apart, give calls a name:

```ts
await generateText({ model, prompt, telemetry: { functionId: 'support-bot' } });
```

### If something goes wrong

| What you see | What to do |
|---|---|
| `Ovra cannot start: the configuration is invalid` | A value in Ovra's `.env` is wrong; the message says which one. If unsure, delete the `.env` file in the `ovra` folder and run `npm run dev` again. |
| `OVRA_API_KEY … looks like a model provider key` | Your OpenAI (or other) key was put where Ovra's key goes. Ovra's key starts with `ov_`. Keep the provider key in your app as `OPENAI_API_KEY`. |
| `address already in use` / port 4600 busy | Another program uses the port. Put `PORT=4700` in Ovra's `.env` (copy `.env.example` to `.env` first), then run `npm run connect` again so your app gets the new address. |
| `Ovra is not running` from `npm run connect` | Start Ovra first (`npm run dev` in the other window), then run the command again. |
| No traces appear | Check that `register()` runs before the first AI call, that your app's `.env` is loaded, and that `ai` is version 7 (`npm ls ai` in your app). A short script that exits right away should call `await flush()` from `@ovra/ai-sdk` at the end. |
| `node: bad option: --env-file` or a syntax error | Your Node.js is too old. Install the LTS version from nodejs.org (step 1). |

### Run it with Docker instead

If you prefer [Docker](https://www.docker.com/products/docker-desktop/) and don't want Node.js installed:

```bash
docker compose up -d
```

Ovra runs at http://localhost:4600 and keeps its data in a Docker volume (`ovra-data`). `docker compose down` stops it (data is kept); `git pull && docker compose up -d --build` updates it; `docker exec ovra npm run demo` adds example data. To connect an app, follow steps 4 and 5 (step 4 needs Node.js in the `ovra` folder for `npm install` and `npm run connect`), or copy the key from **Connect & keys** into your app by hand.

For a single production-style process without Docker: `npm run build && npm start` (http://localhost:4600).

### Connecting by hand

`npm run connect` does three things you can also do yourself: build the package (`npm run build -w packages/ai-sdk`), install it into your app (`npm install /path/to/ovra/packages/ai-sdk`), and put `OVRA_URL` and `OVRA_API_KEY` into your app's `.env` (the dashboard shows both; the key is masked on screen, and **Copy** copies the real one).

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

Rows are plain text by default. If your app takes structured input, open the dataset's **Schema** tab and add fields: type a key, pick its type from the searchable list (text, number, email, date, one of a list, JSON and a few more). The editor looks like the object itself: every object has its own **+ add key** under it, and the **+** on any row puts a key inside that row. Pick **List** and then the type of each item for lists; nest as deep as you need. Ovra writes the zod for you:

```ts
z.object({
  customer: z.object({
    name: z.string(),
    email: z.email(),
  }),
  items: z.array(z.object({
    sku: z.string(),
    qty: z.number().int(),
  })),
  tags: z.array(z.string()).optional(),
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
