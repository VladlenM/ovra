import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ImportRowsModal } from '../components/ImportRowsModal';
import { ItemModal } from '../components/ItemModal';
import { RunDialog } from '../components/RunDialog';
import { RunsTable } from '../components/RunsTable';
import { SchemaTab } from '../components/schema/SchemaTab';
import { blankObject } from '../lib/schema';
import type { FieldType, Item, SchemaField } from '../types';
import { api, useData } from '@/lib/api-client';
import { Icon } from '@/components/icons';
import { Page, Segmented } from '@/components/ui';

export function DatasetDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const ds = useData<any>(`/datasets/${id}`);
  const runs = useData<any[]>(`/datasets/${id}/runs`, 4000);
  const types = useData<FieldType[]>('/schema-field-types');
  const [tab, setTab] = useState<'items' | 'schema' | 'runs'>('items');
  const [importing, setImporting] = useState(false);
  const [howTo, setHowTo] = useState(false);
  const [openRow, setOpenRow] = useState<number | null>(null);
  const d = ds.data;
  if (!d) return null;

  const inSchema: SchemaField[] = d.inputSchema;
  const outSchema: SchemaField[] = d.outputSchema;

  const addRow = async () => {
    const input = inSchema.length ? JSON.stringify(blankObject(inSchema)) : 'New question';
    const expected = outSchema.length ? JSON.stringify(blankObject(outSchema)) : '';
    await api(`/datasets/${id}/items`, { body: { items: [{ input, expected }] } });
    ds.reload();
  };

  return (
    <Page
      crumb={<Link className="crumb" to="/datasets"><Icon.back size={14} /> Datasets</Link>}
      title={d.name}
      subtitle={d.description || undefined}
      actions={<>
        <button className={`btn ${d.items.length ? 'primary' : ''}`} disabled={!d.items.length} title={d.items.length ? undefined : 'Add rows first'} onClick={() => setHowTo(true)}><Icon.play /> Run experiment</button>
        <button className="btn ghost danger icon-btn" aria-label="Delete dataset" title="Delete dataset" onClick={async () => { if (confirm(`Delete “${d.name}” and its runs?`)) { await api(`/datasets/${id}`, { method: 'DELETE' }); nav('/datasets'); } }}><Icon.trash /></button>
      </>}
    >
      <div className="row" style={{ marginBottom: 12 }}>
        <Segmented value={tab} onChange={setTab} options={[
          ['items', `Items · ${d.items.length}`],
          ['schema', inSchema.length || outSchema.length ? 'Schema · set' : 'Schema'],
          ['runs', `Runs · ${runs.data?.length ?? 0}`],
        ]} />
        {tab === 'items' && d.invalidItems > 0 && <span className="badge red">{d.invalidItems} {d.invalidItems === 1 ? 'row does' : 'rows do'} not match the schema</span>}
        <div className="spacer" />
        {tab === 'items' && <>
          <button className="btn" onClick={() => setImporting(true)}>Paste CSV or JSON</button>
          <button className="btn" onClick={addRow}><Icon.plus /> Add row</button>
        </>}
      </div>

      {tab === 'schema' ? (
        <SchemaTab datasetId={id!} input={inSchema} output={outSchema} onSaved={ds.reload} />
      ) : tab === 'items' ? (
        <div className="card" style={{ overflow: 'hidden' }}>
          <table className="table rows-table">
            <thead>
              <tr>
                <th style={{ width: 40 }}>#</th>
                <th style={{ width: '44%' }}>Input</th>
                <th>Expected answer</th>
                <th style={{ width: 130 }} />
              </tr>
            </thead>
            <tbody>
              {d.items.map((it: Item, i: number) => (
                <tr key={it.id} className={`clickable ${it.errors.length ? 'invalid' : ''}`} onClick={() => setOpenRow(i)}>
                  <td className="faint">{i + 1}</td>
                  <td><div className="clamp" style={{ WebkitLineClamp: 2 }}>{preview(it.input)}</div></td>
                  <td className="muted"><div className="clamp" style={{ WebkitLineClamp: 2 }}>{it.expected ? preview(it.expected) : <span className="faint">—</span>}</div></td>
                  <td className="row-badges">
                    {!!it.tools?.length && <span className="badge" title={it.tools.map((t) => t.name).join(', ')}>{it.tools.length} {it.tools.length === 1 ? 'tool' : 'tools'}</span>}
                    {it.sourceTraceId && <span className="badge" title="Added from a trace">trace</span>}
                    {!!it.errors.length && <span className="badge red" title={it.errors.join('\n')}>!</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!d.items.length && <div className="empty">Add a row, paste a CSV, or send rows here from any trace.</div>}
        </div>
      ) : (
        <RunsTable datasetId={id!} runs={runs.data ?? []} onRun={() => setHowTo(true)} />
      )}

      {openRow !== null && d.items[openRow] && types.data && (
        <ItemModal
          item={d.items[openRow]}
          index={openRow}
          total={d.items.length}
          types={types.data}
          inSchema={inSchema}
          outSchema={outSchema}
          onClose={() => setOpenRow(null)}
          onSaved={ds.reload}
          onMove={(delta) => setOpenRow((r) => Math.max(0, Math.min(d.items.length - 1, (r ?? 0) + delta)))}
        />
      )}
      {importing && <ImportRowsModal datasetId={id!} onClose={() => setImporting(false)} onDone={() => (setImporting(false), ds.reload())} />}
      {howTo && (
        <RunDialog
          dataset={{ id: d.id, name: d.name }}
          rows={d.items.length}
          hasInputSchema={inSchema.length > 0}
          hasOutputSchema={outSchema.length > 0}
          inputFields={inSchema.map((f) => f.name)}
          rowsWithTools={d.items.filter((it: Item) => it.tools?.length).length}
          onClose={() => (setHowTo(false), runs.reload())}
        />
      )}
    </Page>
  );
}



/** One line of a row for the list: plain text as is, JSON as `key: value` pairs. */
function preview(raw: string) {
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.entries(v).map(([k, x]) => `${k}: ${typeof x === 'string' ? x : Array.isArray(x) ? `[${x.length}]` : JSON.stringify(x)}`).join(' · ');
    }
  } catch {}
  return raw;
}
