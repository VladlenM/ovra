import { useState } from 'react';
import { Msg, short } from '../lib/genai';
import { Rich } from '@/components/ui';

/** Long text shows its beginning first; the full text is one click away (nothing is cut on the server). */
function Long({ text, limit = 1600, rich }: { text: string; limit?: number; rich?: boolean }) {
  const [open, setOpen] = useState(false);
  if (text.length <= limit) return rich ? <Rich text={text} /> : <>{text}</>;
  return (
    <>
      {open ? text : `${text.slice(0, limit).trimEnd()}…`}
      <button className="more-btn" onClick={() => setOpen(!open)}>{open ? 'Show less' : `Show all · ${text.length.toLocaleString()} characters`}</button>
    </>
  );
}

const asText = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v, null, 0) ?? '');

export function Message({ m }: { m: Msg }) {
  const role = m.role === 'user' ? 'user' : m.role === 'system' ? 'system' : 'assistant';
  // A tool result only carries the call id; the tool's name is on the call.
  const names = new Map((m.parts ?? []).filter((p: any) => p.type === 'tool_call' && p.id).map((p: any) => [p.id, p.name]));
  return (
    <>
      {(m.parts ?? []).map((p: any, i) => {
        if (p.type === 'text') return (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: role === 'user' ? 'flex-end' : 'flex-start' }}>
            <div className="bubble-role">{role === 'user' ? 'User' : role === 'system' ? 'System' : 'Assistant'}</div>
            <div className={`bubble ${role}`}><Long text={String(p.content ?? '')} rich={role === 'assistant'} /></div>
          </div>
        );
        if (p.type === 'tool_call') return <div key={i} className="tool-chip">Calls <b>{p.name}</b> <span className="mono muted">{short(p.arguments)}</span></div>;
        if (p.type === 'tool_call_response') {
          const name = p.name || names.get(p.id);
          return <div key={i} className="tool-chip">Tool result{name && <> · <b>{name}</b></>} <span className="mono muted"><Long text={asText(p.response ?? p.result)} limit={900} /></span></div>;
        }
        return null;
      })}
    </>
  );
}
