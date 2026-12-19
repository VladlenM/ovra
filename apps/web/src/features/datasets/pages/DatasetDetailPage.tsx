import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ImportRowsModal } from '../components/ImportRowsModal';
import { RunHowToModal } from '../components/RunHowToModal';
import { RunsTable } from '../components/RunsTable';
import { api, useData } from '@/lib/api-client';
import { ago, ms, num } from '@/lib/format';
import { Icon } from '@/components/icons';
import { Cell, Code, Modal, Page, PassBar, Segmented, toast } from '@/components/ui';

export function DatasetDetailPage() {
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
        <RunsTable runs={runs.data ?? []} onRun={() => setHowTo(true)} />
      )}

      {importing && <ImportRowsModal datasetId={id!} onClose={() => setImporting(false)} onDone={() => (setImporting(false), ds.reload())} />}
      {howTo && <RunHowToModal name={d.name} onClose={() => setHowTo(false)} />}
    </Page>
  );
}

