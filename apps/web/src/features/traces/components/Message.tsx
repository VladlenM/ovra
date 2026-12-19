import { Msg, short } from '../lib/genai';

export function Message({ m }: { m: Msg }) {
  const role = m.role === 'user' ? 'user' : m.role === 'system' ? 'system' : 'assistant';
  return (
    <>
      {(m.parts ?? []).map((p, i) => {
        if (p.type === 'text') return (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: role === 'user' ? 'flex-end' : 'flex-start' }}>
            <div className="bubble-role">{role === 'user' ? 'User' : role === 'system' ? 'System' : 'Assistant'}</div>
            <div className={`bubble ${role}`}>{p.content}</div>
          </div>
        );
        if (p.type === 'tool_call') return <div key={i} className="tool-chip">Calls <b>{p.name}</b> <span className="mono muted">{short(p.arguments)}</span></div>;
        if (p.type === 'tool_call_response') return <div key={i} className="tool-chip">Tool result <span className="mono muted">{short(p.response ?? p.result)}</span></div>;
        return null;
      })}
    </>
  );
}

