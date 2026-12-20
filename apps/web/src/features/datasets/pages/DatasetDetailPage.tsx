import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ImportRowsModal } from '../components/ImportRowsModal';
import { RunHowToModal } from '../components/RunHowToModal';
import { RunsTable } from '../components/RunsTable';
import { SchemaTab } from '../components/schema/SchemaTab';
import { ValueForm } from '../components/ValueForm';
import type { FieldType, SchemaField } from '../types';
import { api, useData } from '@/lib/api-client';
import { Icon } from '@/components/icons';
import { Cell, Page, Segmented, toast } from '@/components/ui';

export function DatasetDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const ds = useData<any>(`/datasets/${id}`);
  const runs = useData<any[]>(`/datasets/${id}/runs`, 4000);
  const types = useData<FieldType[]>('/schema-field-types');
  const [tab, setTab] = useState<'items' | 'schema' | 'runs'>('items');
  const [importing, setImporting] = useState(false);
  const [howTo, setHowTo] = useState(false);
  const d = ds.data;
  if (!d) return null;

  const inSchema: SchemaField[] = d.inputSchema;
  const outSchema: SchemaField[] = d.outputSchema;

  const addRow = async () => {
    const input = inSchema.length ? JSON.stringify(blank(inSchema)) : 'New question';
    const expected = outSchema.length ? JSON.stringify(blank(outSchema)) : '';
    await api(`/datasets/${id}/items`, { body: { items: [{ input, expected }] } });
    ds.reload();
  };
  const save = (itemId: string, field: string) => async (v: string) => {
    await api(`/items/${itemId}`, { method: 'PATCH', body: { [field]: v } });
    toast('Saved');
    ds.reload();
  };
  const cell = (fields: SchemaField[], value: string, onSave: (v: string) => void, placeholder?: string) =>
    fields.length && types.data ? <ValueForm fields={fields} types={types.data} value={value} onSave={onSave} /> : <Cell value={value} placeholder={placeholder} onSave={onSave} />;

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
        <Segmented value={tab} onChange={setTab} options={[
          ['items', `Items · ${d.items.length}`],
          ['schema', inSchema.length || outSchema.length ? `Schema · ${inSchema.length + outSchema.length} fields` : 'Schema'],
          ['runs', `Runs · ${runs.data?.length ?? 0}`],
        ]} />
        {tab === 'items' && d.invalidItems > 0 && <span className="badge red">{d.invalidItems} {d.invalidItems === 1 ? 'row does' : 'rows do'} not match the schema</span>}
        <div className="spacer" />
        {tab === 'items' && <>
          <button className="btn" onClick={() => setImporting(true)}>Paste CSV or JSON</button>
          <button className="btn primary" onClick={addRow}><Icon.plus /> Add row</button>
        </>}
      </div>

      {tab === 'schema' ? (
        <SchemaTab datasetId={id!} input={inSchema} output={outSchema} onSaved={ds.reload} />
      ) : tab === 'items' ? (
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
                <tr key={it.id} className={it.errors.length ? 'invalid' : ''}>
                  <td className="faint">{i + 1}</td>
                  <td>{cell(inSchema, it.input, save(it.id, 'input'))}</td>
                  <td>
                    {cell(outSchema, it.expected, save(it.id, 'expected'), 'What a good answer says')}
                    {!!it.errors.length && (
                      <ul className="row-errors">{it.errors.map((e: string) => <li key={e}>{e}</li>)}</ul>
                    )}
                  </td>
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


/** A starting value for a new row: sensible empty values per type. */
function blank(fields: SchemaField[]) {
  const v: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.optional) continue;
    if (f.type === 'boolean') v[f.name] = false;
    else if (f.type === 'enum') v[f.name] = f.options?.[0] ?? '';
    else if (f.type.endsWith('[]')) v[f.name] = [];
    else if (f.type === 'string') v[f.name] = '';
  }
  return v;
}
