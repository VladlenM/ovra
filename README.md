<p align="center"><img src="docs/banner.png" alt="Ovra: see, test and score what your AI SDK app does" width="100%"></p>

<p align="center">
  <a href="https://www.npmjs.com/package/ovra-ai-sdk"><img src="https://img.shields.io/npm/v/ovra-ai-sdk?color=0a84ff&label=ovra-ai-sdk" alt="npm"></a>
  <img src="https://img.shields.io/badge/AI%20SDK-7-000?logo=vercel" alt="Vercel AI SDK 7">
  <img src="https://img.shields.io/badge/self--hosted-one%20command-bf5af2" alt="self-hosted">
  <img src="https://img.shields.io/badge/license-MIT-30d158" alt="MIT">
</p>

# Ovra

**A small, self-hosted place to see, test and score what your AI app does.**

Ovra collects traces from apps built with the [Vercel AI SDK 7](https://ai-sdk.dev), shows every model call and tool call in plain language, and scores the answers with simple evaluators. You keep a few datasets of questions you care about, run your app against them, and see whether a prompt change made things better or worse.

It does three things and tries to do them well:

- **Traces.** Every `generateText`, `streamText`, agent step and tool call, as a conversation and a timeline.
- **Evaluators.** Two kinds, one shape. **Decision**: an AI judge answers your yes/no question about each answer (“Did it finish the task without making things up?”). **Output check**: a fixed rule (contains, pattern, JSON, length, response time, token budget, tool used, matches the expected answer), instant and free. Each answer is scored once.
- **Datasets and runs.** Inputs with expected answers. Type them, paste a CSV, or send a real trace to a dataset in one click. Run your code against a dataset, then compare two runs: what got better, what broke, answers side by side.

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
git clone https://github.com/VladlenM/ovra.git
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

- installs the small [`ovra-ai-sdk`](https://www.npmjs.com/package/ovra-ai-sdk) package into your app from npm,
- checks that Ovra accepts the key,
- adds two lines to your app's `.env` file: `OVRA_URL` (where Ovra runs) and `OVRA_API_KEY` (the key your app uses to send traces to Ovra). Ovra created the key for you; you can also see it on the **Settings** page.

It changes nothing else in your app. It ends with "One step left".

### 5. Add one line to your app

Call `register()` once when your app starts, **before** any AI call.

**A Node.js script or server** (for example `index.js`): put this at the very top of the file that starts your app:

```js
import { register } from 'ovra-ai-sdk';
register();
```

and start the app with its `.env` loaded: `node --env-file=.env index.js`. If your app already loads `.env` (for example with `dotenv`), start it the way you always do.

**Next.js**: create a file `instrumentation.ts` next to `package.json`:

```ts
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const ovra = await import('ovra-ai-sdk');
    ovra.register();
  }
}
```

Next.js reads `.env` on its own. If it complains about the package, add `serverExternalPackages: ['ovra-ai-sdk']` to `next.config`.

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
| No traces appear | Check that `register()` runs before the first AI call, that your app's `.env` is loaded, and that `ai` is version 7 (`npm ls ai` in your app). A short script that exits right away should call `await flush()` from `ovra-ai-sdk` at the end. |
| `node: bad option: --env-file` or a syntax error | Your Node.js is too old. Install the LTS version from nodejs.org (step 1). |
| `Found another Vite dev process` or the page shows nothing | An earlier `npm run dev` is still running. Press **Ctrl + C** in that window, or stop it with `lsof -ti :5173 -ti :4600 \| xargs kill`, then run `npm run dev` again. |
| `database disk image is malformed` | The database file was damaged, usually by another program writing to it while Ovra ran. Stop Ovra and put a copy from `data/backups` (see `npm run backup` below) in place of `data/ovra.db`. Never edit `data/ovra.db` with other tools while Ovra runs. |

### Run it with Docker instead

If you prefer [Docker](https://www.docker.com/products/docker-desktop/) and don't want Node.js installed:

```bash
docker compose up -d
```

Ovra runs at http://localhost:4600 and keeps its data in a Docker volume (`ovra-data`). `docker compose down` stops it (data is kept); `git pull && docker compose up -d --build` updates it; `docker exec ovra npm run demo` adds example data. To connect an app, follow steps 4 and 5 (step 4 needs Node.js in the `ovra` folder for `npm install` and `npm run connect`), or copy the key from **Settings** into your app by hand. For a real server with HTTPS and a password, see [Deploy to a server](#deploy-to-a-server).

For a single production-style process without Docker: `npm run build && npm start` (http://localhost:4600).

**Backups.** `npm run backup` writes a consistent copy of the database to `data/backups/` while Ovra keeps running. Keep `data/secret.key` with it if you use the AI judge.

### Connecting by hand

`npm run connect` does three things you can also do yourself: install the package into your app (`npm install ovra-ai-sdk`, or `npm pack` in `packages/ai-sdk` and install the `.tgz` file if it isn't on npm yet), and put `OVRA_URL` and `OVRA_API_KEY` into your app's `.env` (the dashboard shows both; the key is masked on screen, and **Copy** copies the real one).

Under the hood `register()` sets up OpenTelemetry with the official [`@ai-sdk/otel`](https://www.npmjs.com/package/@ai-sdk/otel) integration and an OTLP/HTTP exporter. If you already have your own OpenTelemetry setup, skip the package and point any OTLP/HTTP **JSON** exporter at `POST /v1/traces` with `Authorization: Bearer <key>`.

![A trace](docs/trace.png)

## Run an experiment

Open a dataset and press **Run experiment**. One window asks two things: where the answers come from, and which evaluators score them. A run can’t start without at least one evaluator, because a run nobody scores tells you nothing.

![Run experiment](docs/run-dialog.png)

**Where the answers come from**

- **Your app** (best for agents). Ovra calls an endpoint in your app once per row, and your real code runs: tools, retrieval, everything. Add the endpoint with the SDK:

  ```ts
  import { experimentMiddleware } from 'ovra-ai-sdk';

  // Express / Node. Only where you run experiments, e.g. not in production:
  app.post('/ovra/experiment', experimentMiddleware((input, ctx) =>
    myAgent({ input, ...ctx }),   // pass ctx to your AI SDK call
  ));
  ```

  ```ts
  // Next.js: app/ovra/experiment/route.ts
  import { experimentHandler } from 'ovra-ai-sdk';
  export const POST = experimentHandler((input, ctx) => generateText({ model, prompt: input, ...ctx }));
  ```

  Paste the endpoint’s address in the dialog and press **Test**: it tells you whether the app is running, the path exists and the key matches. Ovra signs every request with your Ovra API key (HMAC, like Stripe webhooks) and the handler checks it against `OVRA_API_KEY`, so there is no extra secret and nobody else can trigger the endpoint. The handler sends the trace before it answers; if your code forgets `ctx` or doesn’t use the AI SDK, return the answer and Ovra scores that instead. Point the endpoint at a code path that doesn’t publish or charge anything: a run is a test.

- **A prompt.** Ovra calls OpenAI (the key from **Settings**) with a system prompt and a message you write in the dialog; `{{input}}` is the row, `{{input.field}}` a field of it. If the dataset has an output schema, answers come back as JSON that matches it. Good for comparing prompts or models without touching code.

  **Agents too, with mocked tools.** A row can carry **tools**: each with its name (as in your code), a description, an input and output schema, and answers. With **Answer tool calls from each row’s Tools** ticked (the default), the model gets those tools and Ovra answers its calls from the row: the answer written for exactly that input, otherwise the one “for any input”, otherwise “no answer”. Nothing in your code runs, every call lands in the trace, and checks like *Uses a tool* and the AI judge see them. So you can rewrite an agent’s prompt and see whether it still picks the right tools in the right order. Rows added from a trace (**Add to dataset**) come with the agent’s real tools and real answers filled in, each answer kept for the exact input it was recorded with. When a new prompt makes the agent call a tool differently, it gets “no recorded answer” rather than another call’s data, and the run marks the row with **No recorded answer for …**, so you can add an answer for that input on the row’s Tools tab (or untick *Only when the input is…* to answer any input).

- **A script.** `runExperiment()` from your code, handy in CI:

  ```ts
  import { register, runExperiment } from 'ovra-ai-sdk';

  register();
  await runExperiment('support-faq', (input, ctx) =>
    generateText({ model, prompt: input, ...ctx }),
    { name: 'Shorter system prompt' },
  );
  ```

**While it runs** the run page shows progress row by row, failed rows with the reason (“Your app answered 500: …”), and a **Stop** button. When it finishes it says right away how it compares with the previous run (“This run fixed 2 answers and broke 1”), with a link to the side-by-side comparison. **Run again** repeats it with the same settings after you change your code. The dialog remembers the endpoint and prompt per dataset.

**Filling a dataset from a script.** `POST /v1/datasets/<name>/items` with `Authorization: Bearer <key>` adds rows (objects are stored as JSON) and creates the dataset if needed, so a script can save real inputs, for example today’s candidates for a news agent, and you run them later.

![A run](docs/run.png)

### Dataset rows

The rows list stays short: one line of input and expected answer each. Click a row to open it, with three tabs: **Content** (input and expected answer, as a form if the dataset has a schema), **Tools** (the tools and mocked answers above) and **Settings** (notes, where the row came from, delete). The arrows at the top move to the previous or next row.

![A row's tools](docs/row-tools.png)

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

An evaluator scores answers. Every evaluator has the same two parts: **how to judge** and **what to evaluate**.

**How to judge**

- **Decision (AI judge).** Write one yes/no question where “yes” means a good answer, for example *“Did the agent generate at least one article and finish with a clear summary?”*. A model reads the whole trace and answers with a short reason. It sees the instructions your app gave the model, the full conversation (so pass the message history with `messages` and the judge sees it too), every tool call and its result, the final answer, and, on dataset runs, the expected answer. Needs an OpenAI key in **Settings → AI judge**.
- **Output check.** A fixed rule, instant and free:

| Check | What passes |
|---|---|
| Contains text / Does not contain | The answer includes, or never includes, some text |
| Matches pattern | A regular expression matches |
| Valid JSON | The answer parses as JSON |
| Length | Character count is within a range |
| Response time | The whole call finished under a limit |
| Token budget | Input + output tokens stay under a budget |
| Uses a tool | The agent called a given tool |
| Matches expected / Includes expected / Similar to expected | Compared with the dataset's expected answer (dataset runs only) |

**What to evaluate**: tick **Incoming traces** (all agents, or one `functionId`) and/or the **datasets** whose runs it should score. The editor has a **Try it** box that runs the evaluator on a recent trace without saving anything.

**Each answer is scored once.** A score, once written, never changes by itself: a late span or a restart does not judge an answer again. New evaluators score new answers; **Score past** in the list scores earlier answers that evaluator hasn’t seen yet. If the judge fails (rate limit, wrong key), the answer is marked and **Retry** sends it again; answers that waited for a key are judged as soon as you save one.

![New evaluator](docs/evaluator.png)

### The AI judge key

Paste your OpenAI key in **Settings → AI judge** and pick the model (default `gpt-6-luna`, small and cheap; yes/no questions don’t need more). **Test** makes one tiny call to check both. An OpenAI-compatible base URL (a proxy, or another provider’s OpenAI-compatible API) is optional.

The key is encrypted with AES-256-GCM before it is stored and is never sent back to the browser. The encryption key lives in `secret.key` next to the database (created on first use, permissions 600), or comes from `OVRA_SECRET_KEY`. Back it up together with the database: a copy of the database alone can’t reveal the key, and without `secret.key` you just paste the OpenAI key again.

## Compare two runs

On a dataset’s **Runs** tab, tick two runs and press **Compare selected** (or **Compare last two**; on a run’s page, **Compare with another run**). The older run is A, the newer B, and ⇄ swaps them. Ovra answers one question first, “what did B change?”, and then shows only what you need to check it:

- a one-line verdict, like **“B fixed 2 answers and broke 1”**, with pass rate per evaluator, time and tokens, A → B;
- the rows whose result moved (**Worse** first, then **Better**), each with both answers side by side and the checks that flipped outlined (“was ✓”);
- **Reworded** rows (same verdicts, different text) and the rest stay one click away under **All**. `j` / `k` move between rows.

![Comparing two runs](docs/compare.png)

## Deploy to a server

So far Ovra ran on your computer. To trace an app that runs in production, put Ovra on a server your app can reach. You need:

- a small Linux server (Ubuntu, 2 GB RAM is plenty) from Hetzner, DigitalOcean, Lightsail or similar,
- a domain or subdomain for it, for example `ovra.example.com`.

### 1. Point the domain at the server

In your domain's DNS settings, add an **A record**: name `ovra` (or whatever you like), value: the server's IP address. It can take a few minutes to start working.

### 2. Install Docker on the server

Connect to the server (your provider shows the command, usually `ssh root@<server IP>`), then:

```bash
curl -fsSL https://get.docker.com | sh
```

### 3. Download and configure Ovra

```bash
git clone https://github.com/VladlenM/ovra.git
cd ovra/deploy
cp .env.example .env
echo "ov_$(openssl rand -hex 24)"     # prints a new API key: copy it
nano .env
```

In the editor fill in three lines, then save with **Ctrl + O**, **Enter**, and exit with **Ctrl + X**:

```bash
OVRA_DOMAIN=ovra.example.com      # your domain, without https://
OVRA_API_KEY=ov_...               # the key you just printed
OVRA_UI_PASSWORD=...              # a password for the web UI, at least 8 characters
```

### 4. Start it

```bash
docker compose up -d --build
```

The first start takes a few minutes. Then open `https://ovra.example.com`: the browser asks for a user name (`ovra`) and your password. HTTPS is set up automatically by [Caddy](https://caddyserver.com), which this setup runs next to Ovra.

Only ports 80 and 443 are open to the world; Ovra itself sits behind Caddy. Apps send traces with the API key, never with the UI password.

### 5. Connect your production app

On **your computer**, in the `ovra` folder:

```bash
npm run connect -- /path/to/your-app --url https://ovra.example.com --key ov_... --env .env.production
```

It installs the package, checks that the server accepts the key, and writes `OVRA_URL` and `OVRA_API_KEY` into `.env.production` of your app. Use the file your app reads in production, or leave `--env` out to write `.env`.

Where your app is hosted (Vercel, Railway, Render, your own server), set the same two **environment variables** in its settings:

```bash
OVRA_URL=https://ovra.example.com
OVRA_API_KEY=ov_...
```

`register()` from step 5 of Getting started is all the code you need. Deploy, use your app, and traces appear in Ovra.

### Updating, backups, logs

On the server, in `ovra/deploy`:

```bash
git pull && docker compose up -d --build      # update to the latest version (data is kept)
docker compose exec ovra npm run backup        # copy of the database into /data/backups
docker compose cp ovra:/data/backups ./backups # bring the backups out of Docker
docker compose cp ovra:/data/secret.key ./backups/ # the key that decrypts the AI judge's OpenAI key
docker compose logs -f ovra                    # see what Ovra is doing
docker compose down                            # stop (data is kept)
```

### Other platforms

Ovra is one Docker container with one SQLite file, so any host that runs a Dockerfile and keeps a disk works:

- **Railway**: new project from your GitHub fork of `ovra` (it finds the Dockerfile), add a **volume** mounted at `/data`, set the variables `OVRA_API_KEY` and `OVRA_UI_PASSWORD`, and generate a public domain in the service's networking settings.
- **Render**: new **Web Service** from the repo with the Docker runtime, add a **disk** mounted at `/data` (disks need a paid instance), set the same two variables, and use `/health` as the health check path.
- **Fly.io**: `fly launch` from the repo, a volume mounted at `/data`, and the two variables as secrets.

Without a persistent disk at `/data`, every restart starts with an empty Ovra. HTTPS comes from the platform, so Caddy is not needed there.

### All settings

| Variable | What it does |
|---|---|
| `PORT` | Port Ovra listens on. Default `4600`. Platforms like Railway and Render set it for you. |
| `OVRA_API_KEY` | The key apps use to send traces (`ov_` + at least 16 characters). Empty: Ovra creates one. Set it on servers so the key never changes. |
| `OVRA_UI_PASSWORD` | Asks for a password before the web UI (at least 8 characters). Empty: no password, fine on your own computer. |
| `OVRA_UI_USER` | User name for that password. Default `ovra`. |
| `OVRA_SECRET_KEY` | Encrypts secrets stored in the database (the AI judge’s OpenAI key): 64 hex characters, `openssl rand -hex 32`. Empty: Ovra creates `secret.key` next to the database. |
| `OVRA_DB` | Where the SQLite file lives. Default `./data/ovra.db`, in Docker `/data/ovra.db`. |

Every setting is checked when Ovra starts. A wrong value stops it with a message that names the variable and says what to fix. `GET /health` is always open, for uptime checks.

## How it works

```
your app ──(AI SDK 7 + @ai-sdk/otel)──► OTLP/HTTP JSON ──► /v1/traces
                                                             │
                                      spans ─► SQLite ─► trace summary ─► evaluators ─► scores
                                                                              │
                                                               AI judge queue ─► OpenAI (Decision evaluators)
                                                             │
                                                React UI ◄── /api
```

AI SDK 7 emits spans that follow the OpenTelemetry GenAI conventions (`invoke_agent`, `chat`, `execute_tool`, with `gen_ai.input.messages`, `gen_ai.output.messages`, token usage and so on). Ovra stores the spans, builds one summary row per trace, and scores it when the root span arrives. Runs started from Ovra go through a small runner: it calls your endpoint (signed) or the model, a few rows at a time, and records each row’s outcome. Output checks score right away; Decision evaluators go through a small queue (two calls at a time) to the AI judge. Each (trace, evaluator) pair gets one score row, claimed before the judge is called, so nothing is judged twice.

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
      common/           cross-cutting code: ApiKeyGuard, UI password, secret encryption, id helper
      modules/
        ingest/         POST /v1/traces: OTLP/JSON parser → spans
        traces/         trace summaries, list and detail
        evaluators/     output checks, AI judge (queue + transcript), ScoringService
        datasets/       datasets and their rows
        runs/           runs (your app / prompt / script), runner, comparing two runs (+ /v1/runs, /v1/datasets for scripts)
        api-keys/       keys for apps that send data
        settings/       AI judge settings (key stored encrypted)
        overview/       dashboard and sidebar numbers
  web/                  React + Vite (feature-based, Bulletproof React style)
    src/
      app/              App (routes) and layout
      features/
        dashboard/      welcome, setup guide, 7-day stats
        traces/         list, detail, GenAI span helpers
        datasets/       list, editor, import, run dialog, runs table
        runs/           live run page, compare two runs
        evaluators/     list and editor
        settings/       API keys, AI judge, connect guide
      components/       shared UI (ui/, icons, StatCard, ConnectSteps)
      lib/              api client, formatting
      styles/           global CSS (light and dark)
packages/
  ai-sdk/               the `ovra-ai-sdk` npm package: register() and runExperiment()
examples/
  agent/                demo support agent
scripts/                npm run connect, npm run backup
deploy/                 docker compose + Caddy for a server with HTTPS
```

Each server module follows the usual NestJS pattern: a `*.controller.ts` for HTTP, a `*.service.ts` for logic, and a `*.module.ts` that declares what it needs and exports. Dependencies only point one way: `ingest → traces → evaluators`, `runs → traces + datasets`. In the web app, features never import from each other; shared pieces live in `components/` and `lib/`, and imports use the `@/` alias.

## What it is not

Ovra is deliberately small. Compared with platforms like Langfuse or Braintrust it has no prompt management, no user accounts or teams (one password for the UI), no cost tracking, its AI judge answers yes/no questions with OpenAI only, and SQLite is not built for millions of traces a day. If you need those, use one of them. If you want to see what your agent did and catch regressions before you ship, this might be enough.

## License

MIT
