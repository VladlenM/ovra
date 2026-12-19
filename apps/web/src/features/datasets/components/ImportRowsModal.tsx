import { useState } from 'react';
import { api } from '@/lib/api-client';
import { Modal, toast } from '@/components/ui';
import { parseRows } from '../lib/parse-rows';

export function ImportRowsModal({ datasetId, onClose, onDone }: { datasetId: string; onClose: () => void; onDone: () => void }) {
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

