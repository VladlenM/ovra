import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { origin } from '../connect';
import { Cell, Code, Icon, Modal, Page, PassBar, Segmented, ago, api, ms, num, toast, useData } from '../ui';

export function DatasetDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const ds = useData<any>(`/datasets/${id}`);
  const runs = useData<any[]>(`/datasets/${id}/runs`, 4000);
  const [tab, setTab] = useState<'items' | 'runs'>('items');
  const [importing, setImporting] = useState(false);
  const [howTo, setHowTo] = useState(false);
  const d = ds.data;
  if (!d) return null;

  const addRow = async () => {
    await api(`/datasets/${id}/items`, { body: { items: [{ input: 'New question', expected: '' }] } });
    ds.reload();
  };
  const save = (itemId: string, field: string) => async (v: string) => {
    await api(`/items/${itemId}`, { method: 'PATCH', body: { [field]: v } });
    toast('Saved');
  };

  return (
    <Page
      crumb={<Link className="crumb" to="/datasets"><Icon.back size={14} /> Datasets</Link>}
      title={<span className="mono" style={{ fontSize: 26, fontFamily: 'inherit' }}>{d.name}</span>}
      subtitle={d.description || undefined}
      actions={<>
        <button className="btn" onClick={() => setHowTo(true)}><Icon.play /> Run experiment</button>
        <button className="btn danger" onClick={async () => { if (confirm(`Delete “${d.name}” and its runs?`)) { await api(`/datasets/${id}`, { method: 'DELETE' }); nav('/datasets'); } }}><Icon.trash /></button>
      </>}
    >
      <div className="row" style={{ marginBottom: 12 }}>
        <Segmented value={tab} onChange={setTab} options={[['items', `Items · ${d.items.length}`], ['runs', `Runs · ${runs.data?.length ?? 0}`]]} />
        <div className="spacer" />
        {tab === 'items' && <>
          <button className="btn" onClick={() => setImporting(true)}>Paste CSV or JSON</button>
          <button className="btn primary" onClick={addRow}><Icon.plus /> Add row</button>
        </>}
      </div>

      {tab === 'items' ? (
        <div className="card" style={{ overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 40 }}>#</th>
                <th>Input</th>
                <th>Expected answer</th>
                <th style={{ width: '22%' }}>Notes</th>
                <th style={{ width: 44 }} />
              </tr>
            </thead>
            <tbody>
              {d.items.map((it: any, i: number) => (
                <tr key={it.id}>
                  <td className="faint">{i + 1}</td>
                  <td><Cell value={it.input} onSave={save(it.id, 'input')} /></td>
                  <td><Cell value={it.expected} placeholder="What a good answer says" onSave={save(it.id, 'expected')} /></td>
                  <td>
                    <Cell value={it.notes} placeholder="Why it matters" onSave={save(it.id, 'notes')} />
                    {it.sourceTraceId && <Link to={`/traces/${it.sourceTraceId}`} className="faint" style={{ fontSize: 12 }}>from a trace →</Link>}
                  </td>
                  <td>
                    <button className="btn ghost sm row-actions" aria-label="Delete row" onClick={async () => { await api(`/items/${it.id}`, { method: 'DELETE' }); ds.reload(); }}><Icon.trash /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!d.items.length && <div className="empty">Add a row, paste a CSV, or send rows here from any trace.</div>}
        </div>
      ) : (
        <Runs runs={runs.data ?? []} onRun={() => setHowTo(true)} />
      )}

      {importing && <Import datasetId={id!} onClose={() => setImporting(false)} onDone={() => (setImporting(false), ds.reload())} />}
      {howTo && <RunHowTo name={d.name} onClose={() => setHowTo(false)} />}
    </Page>
  );
}

function Runs({ runs, onRun }: { runs: any[]; onRun: () => void }) {
  const nav = useNavigate();
  if (!runs.length) return (
    <div className="card empty">
      <Icon.play />
      <h3>No runs yet</h3>
      <p>A run sends every row through your app and scores the answers with your evaluators.</p>
      <button className="btn primary" style={{ marginTop: 10 }} onClick={onRun}>How to start a run</button>
    </div>
  );
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      <table className="table">
        <thead>
          <tr><th>Run</th><th style={{ width: '30%' }}>Checks passed</th><th className="num">Avg time</th><th className="num">Tokens</th><th className="num">Errors</th></tr>
        </thead>
        <tbody>
          {runs.map((r, i) => {
            const prev = runs[i + 1];
            const rate = r.checks ? r.passed / r.checks : 0;
            const delta = prev?.checks ? rate - prev.passed / prev.checks : null;
            return (
              <tr key={r.id} className="clickable" onClick={() => nav(`/runs/${r.id}`)}>
                <td><div style={{ fontWeight: 600 }}>{r.name}</div><div className="faint" style={{ fontSize: 12 }}>{ago(r.createdAt)} · {r.traces} items</div></td>
                <td>
                  <PassBar passed={r.passed} total={r.checks} />
                  {delta != null && Math.abs(delta) > 0.001 && <div style={{ fontSize: 12, marginTop: 4, color: delta > 0 ? 'var(--green)' : 'var(--red)' }}>{delta > 0 ? '▲' : '▼'} {Math.abs(Math.round(delta * 100))} pts vs previous run</div>}
                </td>
                <td className="num">{ms(r.avgMs)}</td>
                <td className="num">{num(r.tokens)}</td>
                <td className="num">{r.errors ? <span className="badge red">{r.errors}</span> : '0'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RunHowTo({ name, onClose }: { name: string; onClose: () => void }) {
  return (
    <Modal title="Run an experiment" subtitle="Experiments run in your code, with your model and your prompt. Ovra records and scores them." onClose={onClose} wide
      footer={<button className="btn primary" onClick={onClose}>Got it</button>}>
      <Code>{`import { register, runExperiment } from '@ovra/ai-sdk';
import { generateText } from 'ai';

register({ url: '${origin()}', apiKey: process.env.OVRA_API_KEY });

await runExperiment('${name}', (input, ctx) =>
  generateText({ model, prompt: input, ...ctx }),
  { name: 'New system prompt' },
);`}</Code>
      <p className="muted" style={{ marginBottom: 0 }}>
        Each row runs once. <span className="mono">ctx</span> tags the trace with the row, so scores that compare against the expected answer work.
        Change the prompt or the model, run again, and compare the runs side by side.
      </p>
    </Modal>
  );
}

function Import({ datasetId, onClose, onDone }: { datasetId: string; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const rows = parseRows(text);
  const save = async () => {
    const r = await api(`/datasets/${datasetId}/items`, { body: { items: rows } });
    toast(`Added ${r.added} rows`);
    onDone();
  };
  return (
    <Modal title="Paste rows" subtitle="CSV with input,expected[,notes] columns, or a JSON array of { input, expected }." onClose={onClose} wide
      footer={<><span className="muted" style={{ marginRight: 'auto' }}>{rows.length} rows found</span><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!rows.length} onClick={save}>Add {rows.length || ''} rows</button></>}>
      <textarea className="textarea mono" style={{ minHeight: 220 }} autoFocus value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'input,expected\n"How do I reset my password?","Use the reset link on the sign-in page."'} />
    </Modal>
  );
}

function parseRows(text: string): { input: string; expected: string; notes: string }[] {
  const t = text.trim();
  if (!t) return [];
  if (t.startsWith('[')) {
    try {
      return JSON.parse(t).map((r: any) => ({ input: String(r.input ?? r.question ?? ''), expected: String(r.expected ?? r.answer ?? r.output ?? ''), notes: String(r.notes ?? '') })).filter((r: any) => r.input);
    } catch {
      return [];
    }
  }
  const lines = csv(t);
  const header = lines[0]?.map((h) => h.toLowerCase().trim()) ?? [];
  const hasHeader = header.includes('input');
  const col = (n: string, fallback: number) => (hasHeader ? header.indexOf(n) : fallback);
  return (hasHeader ? lines.slice(1) : lines)
    .map((l) => ({ input: l[col('input', 0)] ?? '', expected: l[col('expected', 1)] ?? '', notes: l[col('notes', 2)] ?? '' }))
    .filter((r) => r.input.trim());
}

function csv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"', i++);
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\t') (row.push(cell), (cell = ''));
    else if (c === '\n') (row.push(cell), rows.push(row), (row = []), (cell = ''));
    else if (c !== '\r') cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => r.some((x) => x.trim()));
}
