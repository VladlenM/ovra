import { ConnectSteps } from '@/components/ConnectSteps';

/** Shown until the first trace arrives. */
export function ConnectCard({ apiKey }: { apiKey: string }) {
  return (
    <>
      <div className="section-title">Connect your app</div>
      <div className="grid" style={{ gridTemplateColumns: '1fr 300px', alignItems: 'start' }}>
        <div className="card card-pad"><ConnectSteps apiKey={apiKey} /></div>
        <div className="card card-pad">
          <div className="listening"><span className="pulse" /> Waiting for your first trace…</div>
          <p className="muted" style={{ marginTop: 14 }}>No app handy? Run the demo agent. It needs no model key.</p>
          <div className="code" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{`npm run demo`}</div>
          <p className="faint" style={{ fontSize: 12.5, marginTop: 10 }}>With Docker: <span className="mono">docker exec ovra npm run demo</span></p>
          <p className="faint" style={{ fontSize: 12.5, marginTop: 4 }}>This page switches to your dashboard on its own.</p>
        </div>
      </div>
    </>
  );
}
