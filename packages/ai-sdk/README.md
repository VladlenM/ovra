# ovra-ai-sdk

Send [Vercel AI SDK 7](https://ai-sdk.dev) traces to [Ovra](https://github.com/VladlenM/ovra), a small self-hosted place to see, test and score what your AI app does, and run your code against Ovra datasets.

```bash
npm install ovra-ai-sdk
```

Put the address of your Ovra and its API key in your app's `.env` (Ovra shows both on its **Connect & keys** page):

```bash
OVRA_URL=http://localhost:4600
OVRA_API_KEY=ov_...
```

Call `register()` once when your app starts, before the first AI call:

```ts
import { register } from 'ovra-ai-sdk';

register(); // reads OVRA_URL and OVRA_API_KEY
```

Every `generateText`, `streamText`, agent step and tool call now shows up in Ovra. Name your calls to filter them and target evaluators:

```ts
await generateText({ model, prompt, telemetry: { functionId: 'support-bot' } });
```

**Next.js:** call it from `instrumentation.ts`:

```ts
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    (await import('ovra-ai-sdk')).register();
  }
}
```

## Experiments

```ts
import { register, runExperiment } from 'ovra-ai-sdk';

register();

await runExperiment('support-faq', (input, ctx) =>
  generateText({ model, prompt: input, ...ctx }),
  { name: 'Shorter system prompt' },
);
```

Ovra sends the dataset rows, your function runs once per row (4 at a time), and each trace is linked to its row through `ctx`. Compare runs in Ovra. Datasets with a schema hand you parsed objects: `runExperiment<{ message: string }>(...)`.

## API

- `register({ url?, apiKey? })`: starts sending traces. Defaults to `OVRA_URL` (or `http://localhost:4600`) and `OVRA_API_KEY`.
- `flush()`: sends spans still in memory. Call it at the end of short scripts.
- `shutdown()`: flushes and stops.
- `runExperiment(dataset, task, { name?, concurrency? })`: runs `task` over a dataset and records a run.

Needs Node.js 20+ and `ai` 7. MIT license.
