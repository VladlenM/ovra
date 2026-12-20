import { useState } from 'react';
import { ConnectSteps } from '@/components/ConnectSteps';
import { JudgeCard } from '../components/JudgeCard';
import { api, useData } from '@/lib/api-client';
import { maskKey } from '@/lib/mask';
import { ago } from '@/lib/format';
import { Icon } from '@/components/icons';
import { Page, toast } from '@/components/ui';

export function SettingsPage() {
  const keys = useData<any[]>('/keys');
  const [reveal, setReveal] = useState<string | null>(null);
  const overview = useData<any>('/overview');
  const first = overview.data?.firstKey ?? keys.data?.[0]?.key ?? 'ov_your_key';

  const create = async () => {
    const name = prompt('Name this key (for example “production” or “laptop”)');
    if (name === null) return;
    const k = await api('/keys', { body: { name } });
    setReveal(k.id);
    keys.reload();
  };

  return (
    <Page title="Settings" subtitle="Keys for your apps, the AI judge, and how to connect.">
      <div className="card" style={{ overflow: 'hidden' }}>
        <div className="row card-pad" style={{ paddingBottom: 12 }}>
          <div style={{ fontWeight: 650 }}>API keys</div>
          <div className="spacer" />
          <button className="btn sm primary" onClick={create}><Icon.plus /> New key</button>
        </div>
        <table className="table">
          <thead><tr><th>Name</th><th>Key</th><th>Last used</th><th style={{ width: 60 }} /></tr></thead>
          <tbody>
            {keys.data?.map((k) => (
              <tr key={k.id}>
                <td style={{ fontWeight: 550 }}>{k.name}</td>
                <td>
                  <button className="btn ghost sm mono" onClick={() => (navigator.clipboard.writeText(k.key), toast('Key copied'))}>
                    {reveal === k.id ? k.key : maskKey(k.key)}
                  </button>
                </td>
                <td className="muted">{k.lastUsedAt ? ago(k.lastUsedAt) : 'Never'}</td>
                <td>
                  <button className="btn ghost sm quiet" aria-label="Delete key" title="Revoke key" onClick={async () => { if (confirm(`Revoke “${k.name}”? Apps using it stop sending traces.`)) { await api(`/keys/${k.id}`, { method: 'DELETE' }); keys.reload(); } }}><Icon.trash /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section-title">Evaluators</div>
      <JudgeCard />

      <div className="section-title">Connect an app</div>
      <div className="card card-pad"><ConnectSteps apiKey={first} /></div>

      <div className="section-title">Using a different OpenTelemetry setup?</div>
      <div className="card card-pad muted">
        Ovra accepts standard OTLP over HTTP/JSON at <span className="mono">/v1/traces</span> with <span className="mono">Authorization: Bearer &lt;key&gt;</span>.
        Register <span className="mono">new OpenTelemetry()</span> from <span className="mono">@ai-sdk/otel</span> with the AI SDK and point any
        <span className="mono"> OTLPTraceExporter</span> here.
      </div>
    </Page>
  );
}
