import { useEffect, useState } from 'react';
import { api, useData } from '@/lib/api-client';
import { toast } from '@/components/ui';

type Judge = { provider: 'openai'; model: string; baseUrl: string | null; hasKey: boolean; keyHint: string | null; keyUnreadable: boolean };

const MODELS = ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6-astra'];

/** The key and model behind "Decision" evaluators. The key goes in, encrypted; it never comes back out. */
export function JudgeCard() {
  const j = useData<Judge>('/settings/judge');
  const [key, setKey] = useState('');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!j.data) return;
    setModel(j.data.model);
    setBaseUrl(j.data.baseUrl ?? '');
    setAdvanced(!!j.data.baseUrl);
  }, [j.data]);

  if (!j.data) return null;
  const d = j.data;
  const dirty = !!key || model !== d.model || (baseUrl || null) !== d.baseUrl;

  const save = async () => {
    setBusy(true);
    try {
      await api('/settings/judge', { method: 'PUT', body: { ...(key ? { apiKey: key } : {}), model, baseUrl: baseUrl || null } });
      toast(key ? 'Key saved, encrypted' : 'Saved');
      setKey('');
      setTest(null);
      j.reload();
    } catch (e: any) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };

  const runTest = async () => {
    setBusy(true);
    setTest(null);
    try {
      const r = await api<any>('/judge/test', { body: {} });
      setTest(r.ok ? { ok: true, text: `Works: ${d.model} answered ${r.decision ? 'yes' : 'no'}.` } : { ok: false, text: r.message });
    } finally {
      setBusy(false);
    }
  };

  const removeKey = async () => {
    if (!confirm('Remove the OpenAI key? Decision evaluators wait until you add one again.')) return;
    await api('/settings/judge', { method: 'PUT', body: { clearKey: true } });
    setTest(null);
    j.reload();
  };

  return (
    <div className="card card-pad" id="judge">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontWeight: 650 }}>AI judge</div>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5, maxWidth: 560 }}>
            Decision evaluators ask a model one yes/no question about each answer. Ovra calls OpenAI with your key, only for those evaluators.
          </p>
        </div>
        <div className="spacer" />
        <span className={`badge ${d.hasKey ? 'green' : ''}`}>{d.hasKey ? 'Ready' : 'No key yet'}</span>
      </div>

      <div className="judge-grid">
        <div className="field">
          <label className="label">OpenAI API key</label>
          <input
            className="input mono"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={d.hasKey ? `Saved: ${d.keyHint}. Paste a new one to replace it` : 'sk-…'}
            value={key}
            onChange={(e) => setKey(e.target.value.trim())}
          />
          <div className="hint">
            {d.keyUnreadable
              ? 'A key is stored but can’t be decrypted (the secret key changed). Paste it again.'
              : 'Stored encrypted (AES-256-GCM) in Ovra’s database. It is never shown again or sent to the browser.'}
          </div>
        </div>
        <div className="field">
          <label className="label">Model</label>
          <input className="input mono" list="judge-models" value={model} onChange={(e) => setModel(e.target.value)} />
          <datalist id="judge-models">{MODELS.map((m) => <option key={m} value={m} />)}</datalist>
          <div className="hint">A small, fast model is plenty for yes/no questions.</div>
        </div>
      </div>

      {advanced ? (
        <div className="field" style={{ maxWidth: 520 }}>
          <label className="label">Base URL (OpenAI-compatible, optional)</label>
          <input className="input mono" placeholder="https://api.openai.com/v1" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
          <div className="hint">For a proxy or an OpenAI-compatible service. Leave empty for OpenAI.</div>
        </div>
      ) : (
        <button className="more-link" onClick={() => setAdvanced(true)}>Use an OpenAI-compatible endpoint</button>
      )}

      <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
        <button className="btn primary" disabled={!dirty || busy} onClick={save}>Save</button>
        <button className="btn" disabled={!d.hasKey || busy || dirty} onClick={runTest} title={dirty ? 'Save first' : undefined}>{busy ? 'Checking…' : 'Test'}</button>
        {d.hasKey && <button className="btn ghost" onClick={removeKey}>Remove key</button>}
        {test && <span className={`badge ${test.ok ? 'green' : 'red'}`} style={{ whiteSpace: 'normal' }}>{test.text}</span>}
      </div>
    </div>
  );
}
