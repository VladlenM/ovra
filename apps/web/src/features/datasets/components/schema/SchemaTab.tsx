import { useEffect, useState } from 'react';
import { Code, toast } from '@/components/ui';
import { api, useData } from '@/lib/api-client';
import type { FieldType, SchemaField } from '../../types';
import { FieldsEditor } from './FieldsEditor';
import { named } from '../../lib/schema';

type Side = 'inputSchema' | 'outputSchema';

/** Input and expected-output schemas, each with a live zod preview. */
export function SchemaTab({ datasetId, input, output, onSaved }: { datasetId: string; input: SchemaField[]; output: SchemaField[]; onSaved: () => void }) {
  const types = useData<FieldType[]>('/schema-field-types');
  const [draft, setDraft] = useState({ inputSchema: input, outputSchema: output });
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify({ inputSchema: input, outputSchema: output });

  useEffect(() => setDraft({ inputSchema: input, outputSchema: output }), [input, output]);

  const save = async () => {
    try {
      await api(`/datasets/${datasetId}`, { method: 'PATCH', body: draft });
      setError(null);
      toast('Schema saved. Rows are checked against it');
      onSaved();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const fieldTypes = types.data;
  if (!fieldTypes) return null;
  return (
    <>
      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        {(['inputSchema', 'outputSchema'] as Side[]).map((side) => (
          <div className="card card-pad" key={side}>
            <div style={{ fontWeight: 650 }}>{side === 'inputSchema' ? 'Input' : 'Expected output'}</div>
            <p className="muted" style={{ margin: '4px 0 14px', fontSize: 13 }}>
              {side === 'inputSchema'
                ? 'What each row sends to your app. Start with keys; pick Object or List to nest. Leave empty for plain text.'
                : 'What a good answer looks like. Use the same schema with generateObject.'}
            </p>
            <FieldsEditor types={fieldTypes} fields={draft[side]} onChange={(f) => setDraft({ ...draft, [side]: f })} />
            <ZodPreview fields={draft[side]} />
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        {error && <span className="badge red">{error}</span>}
        <div className="spacer" />
        {dirty && <button className="btn" onClick={() => (setDraft({ inputSchema: input, outputSchema: output }), setError(null))}>Discard</button>}
        <button className="btn primary" disabled={!dirty} onClick={save}>Save schema</button>
      </div>
    </>
  );
}

function ZodPreview({ fields }: { fields: SchemaField[] }) {
  const [code, setCode] = useState('z.string()');
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      const ready = named(fields);
      api<{ code: string }>('/schema-preview', { body: { fields: ready } })
        .then((r) => (setCode(r.code), setProblem(null)))
        .catch((e) => setProblem(e.message.replace(/^Schema, /, '')));
    }, 200);
    return () => clearTimeout(t);
  }, [fields]);
  return (
    <div style={{ marginTop: 16 }}>
      <div className="label">zod</div>
      <Code>{code}</Code>
      {problem && <div className="hint" style={{ color: 'var(--red)' }}>{problem}</div>}
    </div>
  );
}
