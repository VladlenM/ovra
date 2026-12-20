import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, useData } from '@/lib/api-client';
import { Code, Modal, Segmented, toast } from '@/components/ui';

type Mode = 'app' | 'prompt' | 'script';
type Evaluator = { id: string; name: string; kind: 'decision' | 'check'; type: string; enabled: boolean; datasets: string[]; config: Record<string, any> };
type Defaults = { mode?: 'app' | 'prompt'; app?: { url?: string; concurrency?: number }; prompt?: { model?: string; system?: string; template?: string; useTools?: boolean } };
type Ping = { ok: boolean; message: string } | null;

const SOURCES: { mode: Mode; title: string; text: string; tag?: string }[] = [
  { mode: 'app', title: 'Your app', text: 'Ovra calls your endpoint once per row. Your real code runs, tools and all.', tag: 'Best for agents' },
  { mode: 'prompt', title: 'A prompt', text: 'Ovra calls OpenAI with a prompt you write here. For quick prompt or model tests.' },
  { mode: 'script', title: 'A script', text: 'You run runExperiment() from your code or CI.' },
];

/**
 * One window to run a dataset: where the answers come from, and who scores them.
 * A run can't start without an evaluator, because a run nobody scores tells you nothing.
 */
export function RunDialog({ dataset, rows, rowsWithTools = 0, hasInputSchema, hasOutputSchema, inputFields, onClose }: {
  dataset: { id: string; name: string };
  rows: number;
  rowsWithTools?: number;
  hasInputSchema: boolean;
  hasOutputSchema: boolean;
  inputFields: string[];
  onClose: () => void;
}) {
  const nav = useNavigate();
  const defaults = useData<Defaults>(`/datasets/${dataset.id}/run-defaults`);
  const evaluators = useData<Evaluator[]>('/evaluators');
  const judge = useData<{ hasKey: boolean; model: string }>('/settings/judge');

  const [mode, setMode] = useState<Mode>('app');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('http://localhost:3000/ovra/experiment');
  const [concurrency, setConcurrency] = useState('2');
  const [model, setModel] = useState('');
  const [system, setSystem] = useState('');
  const [template, setTemplate] = useState('{{input}}');
  const [useTools, setUseTools] = useState(true);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [ping, setPing] = useState<Ping>(null);
  const [pinging, setPinging] = useState(false);
  const [howTo, setHowTo] = useState<'express' | 'next'>('express');
  const [busy, setBusy] = useState(false);

  // Open where the last run left off.
  useEffect(() => {
    const d = defaults.data;
    if (!d) return;
    if (d.mode) setMode(d.mode);
    if (d.app?.url) setUrl(d.app.url);
    if (d.app?.concurrency) setConcurrency(String(d.app.concurrency));
    if (d.prompt?.model) setModel(d.prompt.model);
    if (d.prompt?.system) setSystem(d.prompt.system);
    if (d.prompt?.template) setTemplate(d.prompt.template);
    if (d.prompt?.useTools === false) setUseTools(false);
  }, [defaults.data]);
  useEffect(() => {
    if (judge.data && !model) setModel(judge.data.model);
  }, [judge.data]);
  useEffect(() => {
    if (evaluators.data && chosen === null) setChosen(evaluators.data.filter((e) => e.enabled && e.datasets.includes(dataset.id)).map((e) => e.id));
  }, [evaluators.data]);
  useEffect(() => setPing(null), [url]);

  const list = (evaluators.data ?? []).filter((e) => e.enabled);
  const picked = list.filter((e) => chosen?.includes(e.id));
  const judges = picked.filter((e) => e.kind === 'decision').length;
  const needsKey = (mode === 'prompt' || judges > 0) && judge.data && !judge.data.hasKey;

  const test = async () => {
    setPinging(true);
    try {
      setPing(await api<Ping>('/endpoint-test', { body: { url } }));
    } finally {
      setPinging(false);
    }
  };

  const start = async () => {
    setBusy(true);
    try {
      const body = mode === 'app'
        ? { mode, name, app: { url, concurrency: Number(concurrency) }, evaluatorIds: chosen }
        : { mode, name, prompt: { model, system, template, useTools }, evaluatorIds: chosen };
      const r = await api<{ id: string }>(`/datasets/${dataset.id}/runs`, { body });
      onClose();
      nav(`/runs/${r.id}`);
    } catch (e: any) {
      toast(e.message);
      setBusy(false);
    }
  };

  const ready = mode !== 'script' && picked.length > 0 && rows > 0 && !needsKey && (mode === 'app' ? /^https?:\/\/\S+$/.test(url) : template.trim().length > 0 && model.trim().length > 0);
  const vars = useMemo(() => ['{{input}}', ...(hasInputSchema ? inputFields.map((f) => `{{input.${f}}}`) : [])], [hasInputSchema, inputFields]);

  return (
    <Modal wide title="Run experiment" subtitle={`${dataset.name} · ${rows} ${rows === 1 ? 'row' : 'rows'}`} onClose={onClose}
      footer={mode === 'script' ? <button className="btn primary" onClick={onClose}>Done</button> : <>
        <span className="run-cost">{summary(rows, picked.length, judges, mode)}</span>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ready || busy} onClick={start}>{busy ? 'Starting…' : 'Start run'}</button>
      </>}>
      <div className="label">Answers come from</div>
      <div className="source-grid">
        {SOURCES.map((s) => (
          <button key={s.mode} className={`source ${mode === s.mode ? 'on' : ''}`} onClick={() => setMode(s.mode)}>
            <b>{s.title}{s.tag && <span className="tag green">{s.tag}</span>}</b>
            <span>{s.text}</span>
          </button>
        ))}
      </div>

      {mode === 'app' && (
        <div className="run-section">
          <label className="label">Your app’s experiment endpoint</label>
          <div className="row" style={{ gap: 8 }}>
            <input className="input mono" style={{ flex: 1 }} value={url} onChange={(e) => setUrl(e.target.value.trim())} placeholder="http://localhost:3000/ovra/experiment" />
            <button className="btn" disabled={pinging || !url} onClick={test}>{pinging ? 'Testing…' : 'Test'}</button>
          </div>
          {ping && <div className={`ping ${ping.ok ? 'ok' : 'bad'}`}>{ping.ok ? '✓' : '✕'} {ping.message}</div>}
          <div className="row" style={{ marginTop: 10, gap: 10 }}>
            <span className="muted" style={{ fontSize: 13 }}>Rows at a time</span>
            <Segmented value={concurrency} onChange={setConcurrency} options={[['1', '1'], ['2', '2'], ['4', '4']]} />
          </div>
          <details className="howto">
            <summary>Add the endpoint to your app (2 lines)</summary>
            <Segmented value={howTo} onChange={setHowTo} options={[['express', 'Express / Node'], ['next', 'Next.js']]} />
            <Code>{howTo === 'express' ? `import { experimentMiddleware } from 'ovra-ai-sdk';

// Only where you run experiments, e.g. locally:
app.post('/ovra/experiment', experimentMiddleware((input, ctx) =>
  myAgent({ input, ...ctx }),   // your real code; pass ctx to the AI call
));` : `// app/ovra/experiment/route.ts
import { experimentHandler } from 'ovra-ai-sdk';

export const POST = experimentHandler((input, ctx) =>
  generateText({ model, prompt: input, ...ctx }),
);`}</Code>
            <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>
              Ovra signs each request with your Ovra API key; the handler checks it with <span className="mono">OVRA_API_KEY</span>, so nobody else can trigger it. Use a code path that doesn’t publish or charge anything: the run is a test.
            </p>
          </details>
        </div>
      )}

      {mode === 'prompt' && (
        <div className="run-section">
          <div className="prompt-grid">
            <div className="field" style={{ margin: 0 }}>
              <label className="label">Model</label>
              <input className="input mono" list="run-models" value={model} onChange={(e) => setModel(e.target.value)} />
              <datalist id="run-models">{['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6-astra'].map((m) => <option key={m} value={m} />)}</datalist>
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label className="label">Answer format</label>
              <div className="fake-input">{hasOutputSchema ? 'JSON that matches the output schema' : 'Text'}</div>
            </div>
          </div>
          <div className="field">
            <label className="label">System prompt</label>
            <textarea className="textarea" rows={system.split("\n").length > 3 ? 10 : 4} placeholder="You are a support agent for Acme. Answer in two sentences." value={system} onChange={(e) => setSystem(e.target.value)} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="label">Message for each row</label>
            <textarea className="textarea mono" rows={2} value={template} onChange={(e) => setTemplate(e.target.value)} />
            <div className="chips">{vars.map((v) => <button key={v} className="chip-btn mono" onClick={() => setTemplate((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}${v}`)}>{v}</button>)}</div>
          </div>
          <label className={`tools-toggle ${rowsWithTools ? '' : 'off'}`}>
            <input type="checkbox" checked={useTools && rowsWithTools > 0} disabled={!rowsWithTools} onChange={(e) => setUseTools(e.target.checked)} />
            <div>
              <b>Answer tool calls from each row’s Tools</b>
              <span>{rowsWithTools
                ? `${rowsWithTools} of ${rows} ${rows === 1 ? 'row has' : 'rows have'} tools. The model can call them; Ovra replies with the row’s mocked answers, so you test the agent’s choices without running your code.`
                : 'No row has tools yet. Rows added from a trace bring the agent’s tools; you can also add them in a row’s Tools tab.'}</span>
            </div>
          </label>
          {judge.data && !judge.data.hasKey && <div className="note">Prompt runs call OpenAI with the key from <Link to="/settings#judge">Settings</Link>. Add it first.</div>}
        </div>
      )}

      {mode === 'script' && (
        <div className="run-section">
          <Code>{`import { register, runExperiment } from 'ovra-ai-sdk';
import { generateText } from 'ai';

register(); // OVRA_URL and OVRA_API_KEY from .env

await runExperiment('${dataset.name}', (input, ctx) =>
  generateText({ model, prompt: input, ...ctx }),
  { name: 'New system prompt' },
);`}</Code>
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Handy in CI. The run shows up here and is scored by the evaluators ticked below.</p>
        </div>
      )}

      <div className="label" style={{ marginTop: 20 }}>Scored by</div>
      {evaluators.data && !list.length ? (
        <div className="note">No evaluators yet. <Link to="/evaluators">Create one</Link> first: a yes/no question for the AI judge, or a simple check.</div>
      ) : (
        <div className="scorer-list">
          {list.map((e) => (
            <label key={e.id} className={`scorer ${chosen?.includes(e.id) ? 'on' : ''}`}>
              <input type="checkbox" checked={!!chosen?.includes(e.id)} onChange={(ev) => setChosen((c) => (ev.target.checked ? [...(c ?? []), e.id] : (c ?? []).filter((x) => x !== e.id)))} />
              <div>
                <b>{e.name} <span className={`tag ${e.kind === 'check' ? 'green' : ''}`}>{e.kind === 'decision' ? 'AI judge' : 'Check'}</span></b>
                <span>{e.kind === 'decision' ? `“${e.config.question}”` : e.type.replace(/_/g, ' ')}</span>
              </div>
            </label>
          ))}
        </div>
      )}
      {mode !== 'script' && list.length > 0 && !picked.length && <div className="hint" style={{ color: 'var(--orange, #ff9f0a)' }}>Tick at least one evaluator.</div>}
      {needsKey && mode === 'app' && <div className="note">The AI judge needs the OpenAI key from <Link to="/settings#judge">Settings</Link>.</div>}
      {mode !== 'script' && (
        <div className="field" style={{ marginTop: 16, marginBottom: 0, maxWidth: 320 }}>
          <label className="label">Run name (optional)</label>
          <input className="input" placeholder="e.g. Shorter system prompt" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      )}
    </Modal>
  );
}

function summary(rows: number, evaluators: number, judges: number, mode: Mode) {
  if (!evaluators) return '';
  const calls = mode === 'prompt' ? `${rows} model ${rows === 1 ? 'call' : 'calls'}` : `${rows} ${rows === 1 ? 'call' : 'calls'} to your app`;
  return `${calls} · ${judges ? `up to ${rows * judges} AI judge ${rows * judges === 1 ? 'call' : 'calls'}` : 'checks only, no judge calls'}`;
}
