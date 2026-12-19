import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreateDatasetModal } from '../components/CreateDatasetModal';
import { api, useData } from '@/lib/api-client';
import { ago } from '@/lib/format';
import { Icon } from '@/components/icons';
import { Modal, Page } from '@/components/ui';

export function DatasetsPage() {
  const nav = useNavigate();
  const { data } = useData<any[]>('/datasets');
  const [creating, setCreating] = useState(false);

  return (
    <Page
      title="Datasets"
      subtitle="Questions you care about, with the answers you expect. Run your app against them before every change and see what got better or worse."
      actions={<button className="btn primary" onClick={() => setCreating(true)}><Icon.plus /> New dataset</button>}
    >
      {data && !data.length ? (
        <div className="card empty">
          <Icon.datasets />
          <h3>No datasets yet</h3>
          <p>Start empty and type a few rows, paste a CSV, or open any trace and choose “Add to dataset”.</p>
          <button className="btn primary" style={{ marginTop: 10 }} onClick={() => setCreating(true)}>Create your first dataset</button>
        </div>
      ) : (
        <div className="grid grid-3">
          {data?.map((d) => (
            <button key={d.id} className="card card-pad" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => nav(`/datasets/${d.id}`)}>
              <div style={{ fontWeight: 650, fontSize: 16 }}>{d.name}</div>
              <div className="muted clip" style={{ minHeight: 40, marginTop: 4 }}>{d.description || 'No description'}</div>
              <div className="row" style={{ marginTop: 14 }}>
                <span className="badge">{d.items} items</span>
                <span className="badge blue">{d.runs} runs</span>
                <div className="spacer" />
                <span className="faint" style={{ fontSize: 12 }}>{ago(d.createdAt)}</span>
              </div>
            </button>
          ))}
        </div>
      )}
      {creating && <CreateDatasetModal onClose={() => setCreating(false)} onCreated={(id) => nav(`/datasets/${id}`)} />}
    </Page>
  );
}

