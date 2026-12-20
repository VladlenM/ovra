// A tiny support agent built with the Vercel AI SDK 7, wired to Ovra.
//
//   OVRA_API_KEY=ov_... npm run demo
//
// Without OPENAI_API_KEY it uses a scripted mock model, so you can try
// Ovra with no account and no cost.
import { register, runExperiment, flush } from 'ovra-ai-sdk';
import { generateText, tool, isStepCount } from 'ai';
import { z } from 'zod';
import { existsSync } from 'node:fs';

// Read ovra/.env (same file the server uses) when running from the repo.
const envFile = new URL('../../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

const url = process.env.OVRA_URL ?? `http://localhost:${process.env.PORT || 4600}`;

// No key given? Running next to a local Ovra, so borrow the first key it has.
let apiKey = process.env.OVRA_API_KEY;
if (!apiKey) {
  const keys = await fetch(`${url}/api/keys`).then((r) => r.json()).catch(() => []);
  apiKey = keys[0]?.key;
  if (!apiKey) throw new Error(`Could not reach Ovra at ${url}. Is it running?`);
}
register({ url, apiKey });

/* ----------------------------- the model ----------------------------- */

async function pickModel() {
  if (process.env.OPENAI_API_KEY) {
    const { openai } = await import('@ai-sdk/openai');
    return openai(process.env.OPENAI_MODEL ?? 'gpt-4.1-mini');
  }
  const { MockLanguageModelV4 } = await import('ai/test');
  // Scripted answers, a couple of them wrong on purpose, so evaluators have something to catch.
  const answers = [
    [/refund/i, 'You can get a full refund within 30 days of purchase. Just reply with your order number.'],
    [/ship|deliver/i, 'Standard shipping takes 3 to 5 business days. Express takes 1 to 2.'],
    [/password/i, 'As an AI, I cannot help with that. Please contact support.'],
    [/cancel/i, 'You can cancel any time from Settings → Billing. You keep access until the end of the period.'],
    [/hours|open/i, 'Our support team is available Monday to Friday, 9am to 6pm CET.'],
    [/price|cost|plan/i, 'The Pro plan costs $12 per month or $120 per year.'],
  ];
  const usage = (i, o) => ({ inputTokens: { total: i, noCache: i, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: o, text: o, reasoning: 0 } });
  const text = (t) => ({ content: [{ type: 'text', text: t }], finishReason: { unified: 'stop', raw: 'stop' }, usage: usage(180, Math.ceil(t.length / 4)), warnings: [] });
  return new MockLanguageModelV4({
    provider: 'mock',
    modelId: 'mock-support-1',
    doGenerate: async ({ prompt }) => {
      await new Promise((r) => setTimeout(r, 150 + Math.random() * 900));
      const last = prompt[prompt.length - 1];
      if (last.role === 'tool') {
        const out = last.content[0].output.value;
        return text(`Your order ${out.id} is ${out.status} and should arrive on ${out.eta}.`);
      }
      const q = prompt.filter((m) => m.role === 'user').at(-1).content.map((p) => p.text).join(' ');
      const order = q.match(/#?(\d{4,})/);
      if (order) {
        return {
          content: [{ type: 'tool-call', toolCallId: `c_${order[1]}`, toolName: 'lookupOrder', input: JSON.stringify({ orderId: order[1] }) }],
          finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage: usage(210, 18), warnings: [],
        };
      }
      const hit = answers.find(([re]) => re.test(q));
      return text(hit ? hit[1] : "I'm not sure about that. A teammate will get back to you within one business day.");
    },
  });
}

const model = await pickModel();

const tools = {
  lookupOrder: tool({
    description: 'Find an order by its number',
    inputSchema: z.object({ orderId: z.string() }),
    execute: async ({ orderId }) => ({ id: orderId, status: 'shipped', eta: 'Thursday' }),
  }),
};

function ask(question, extra = {}) {
  return generateText({
    model,
    system: 'You are the support assistant for Acme. Be short and friendly.',
    prompt: question,
    tools,
    stopWhen: isStepCount(4),
    ...extra,
    telemetry: { functionId: 'support-bot', ...(extra.telemetry ?? {}) },
  });
}

/* ----------------------------- setup helpers ----------------------------- */

async function api(path, body) {
  const res = await fetch(`${url}/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

async function seed() {
  const existing = await api('/datasets');
  if (existing.some((d) => d.name === 'support-faq')) return;
  const ds = await api('/datasets', { name: 'support-faq', description: 'Questions customers ask most, with the answer we expect.' });
  await api(`/datasets/${ds.id}/items`, {
    items: [
      { input: 'How do I get a refund?', expected: 'Full refund within 30 days of purchase.' },
      { input: 'How long does shipping take?', expected: 'Standard shipping takes 3 to 5 business days.' },
      { input: 'I forgot my password', expected: 'Use “Forgot password” on the sign-in page to get a reset link.' },
      { input: 'Can I cancel my subscription?', expected: 'Cancel any time from Settings → Billing.' },
      { input: 'Where is my order #48213?', expected: 'Order 48213 has shipped.' },
      { input: 'What are your support hours?', expected: 'Monday to Friday, 9am to 6pm CET.' },
    ],
  });
  // Each evaluator says what it evaluates: incoming traces (live) and/or runs of chosen datasets.
  await api('/evaluators', { name: 'No robotic phrases', type: 'not_contains', config: { text: 'As an AI' }, live: true, datasets: [ds.id] });
  await api('/evaluators', { name: 'Fast enough', type: 'latency', config: { ms: 1000 }, live: true, datasets: [ds.id] });
  await api('/evaluators', { name: 'Close to expected', type: 'similar', config: { threshold: 0.35 }, live: false, datasets: [ds.id] });
  console.log('Seeded dataset “support-faq” and three evaluators.');
}

/* ----------------------------- go ----------------------------- */

const mode = process.argv[2] ?? 'all';

if (mode === 'seed' || mode === 'all') await seed();

if (mode === 'live' || mode === 'all') {
  const questions = [
    'Hi! How do I get a refund?',
    'how long does delivery take to Germany?',
    'Where is my order 99812?',
    'I lost my password, help',
    'Do you have a student discount?',
    'What does the Pro plan cost?',
    'Can I cancel anytime?',
    'Are you open on Saturday?',
  ];
  for (const q of questions) {
    const r = await ask(q, { runtimeContext: { userId: `u_${Math.floor(Math.random() * 900 + 100)}` }, telemetry: { includeRuntimeContext: { userId: true } } });
    console.log(`→ ${q}\n  ${r.text}\n`);
  }
  await flush();
}

if (mode === 'experiment' || mode === 'all') {
  await runExperiment('support-faq', (input, ctx) => ask(input, ctx), { name: process.env.RUN_NAME });
}

process.exit(0);
