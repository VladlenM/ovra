import { useState } from 'react';
import { api, useData } from '@/lib/api-client';
import { Icon } from '@/components/icons';
import { toast } from '@/components/ui';

export function AddToDatasetButton({ traceId }: { traceId: string }) {
  const [open, setOpen] = useState(false);
  const { data } = useData<any[]>(open ? '/datasets' : null);
  const add = async (dsId: string, name: string) => {
    await api(`/datasets/${dsId}/items`, { body: { traceId } });
    setOpen(false);
    toast(`Added to ${name}`);
  };
  const createAndAdd = async () => {
    const name = prompt('Name the new dataset');
    if (!name) return;
    const ds = await api('/datasets', { body: { name } });
    add(ds.id, name);
  };
  return (
    <div style={{ position: 'relative' }}>
      <button className="btn primary" onClick={() => setOpen(!open)}><Icon.plus /> Add to dataset</button>
      {open && (
        <div className="popover">
          {data?.map((d) => <button key={d.id} onClick={() => add(d.id, d.name)}>{d.name} <span className="faint">· {d.items}</span></button>)}
          <button onClick={createAndAdd} style={{ color: 'var(--accent)' }}>+ New dataset…</button>
        </div>
      )}
    </div>
  );
}

