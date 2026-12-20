import { useState } from 'react';
import { maskKey } from '@/lib/mask';
import { toast } from './Toaster';

type Line = { name: string; value: string; secret?: boolean };

/** A `.env` snippet. Secrets stay masked on screen; Copy always copies the real values. */
export function EnvBlock({ lines, file = '.env' }: { lines: Line[]; file?: string }) {
  const [reveal, setReveal] = useState(false);
  const real = lines.map((l) => `${l.name}=${l.value}`).join('\n');
  const hasSecret = lines.some((l) => l.secret);
  return (
    <div className="code env">
      <div className="env-bar">
        <span className="env-file">{file}</span>
        <div className="spacer" />
        {hasSecret && <button className="copy static" onClick={() => setReveal(!reveal)}>{reveal ? 'Hide' : 'Show'}</button>}
        <button className="copy static" onClick={() => (navigator.clipboard.writeText(real), toast('Copied. Paste it into your .env'))}>Copy</button>
      </div>
      {lines.map((l) => (
        <div key={l.name}>
          <span className="k">{l.name}</span>=<span className="s">{l.secret && !reveal ? maskKey(l.value) : l.value}</span>
        </div>
      ))}
    </div>
  );
}
