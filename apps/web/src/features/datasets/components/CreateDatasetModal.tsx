import { useState } from 'react';
import { api } from '@/lib/api-client';
import { Modal } from '@/components/ui';

export function CreateDatasetModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const save = async () => {
    try {
      const d = await api('/datasets', { body: { name, description } });
      onCreated(d.id);
    } catch (e: any) {
      setError(e.message);
    }
  };
  return (
    <Modal title="New dataset" subtitle="Pick a short name. Your code uses it to run experiments." onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!name.trim()} onClick={save}>Create</button></>}>
      <div className="field">
        <label className="label">Name</label>
        <input className="input mono" autoFocus placeholder="support-faq" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && save()} />
      </div>
      <div className="field">
        <label className="label">What is it for?</label>
        <textarea className="textarea" placeholder="Questions customers ask most, with the answer we expect." value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      {error && <div className="badge red">{error}</div>}
    </Modal>
  );
}

