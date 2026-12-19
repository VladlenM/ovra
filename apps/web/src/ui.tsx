import { ReactNode, useEffect, useState } from 'react';

/* ------------------------------ data ------------------------------ */

export async function api<T = any>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init?.method ?? (init?.body ? 'POST' : 'GET'),
    headers: init?.body ? { 'content-type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message ?? `Request failed (${res.status})`);
  return data as T;
}

/** Loads data and reloads on demand; optional polling for live views. */
export function useData<T>(path: string | null, pollMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    const load = () =>
      api<T>(path)
        .then((d) => alive && (setData(d), setError(null)))
        .catch((e) => alive && setError(e.message));
    load();
    const t = pollMs ? setInterval(load, pollMs) : null;
    return () => {
      alive = false;
      if (t) clearInterval(t);
    };
  }, [path, tick, pollMs]);
  return { data, error, reload: () => setTick((n) => n + 1) };
}

/* ------------------------------ formatting ------------------------------ */

export const ms = (v?: number | null) => (v == null ? '—' : v < 1000 ? `${Math.round(v)} ms` : `${(v / 1000).toFixed(v < 10000 ? 2 : 1)} s`);
export const num = (v?: number | null) => (v == null ? '—' : v.toLocaleString());
export const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

export function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/* ------------------------------ components ------------------------------ */

export function Page({ title, subtitle, actions, crumb, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; crumb?: ReactNode; children: ReactNode }) {
  return (
    <div className="page">
      <div className="page-head">
        <div>
          {crumb}
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {actions && <div className="row">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Modal({ title, subtitle, onClose, children, footer, wide }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

let showToast: (m: string) => void = () => {};
export const toast = (m: string) => showToast(m);
export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: any;
    showToast = (m) => {
      setMsg(m);
      clearTimeout(t);
      t = setTimeout(() => setMsg(null), 2200);
    };
  }, []);
  return msg ? <div className="toast">{msg}</div> : null;
}

export function Code({ children }: { children: string }) {
  return (
    <div className="code">
      <button className="copy" onClick={() => (navigator.clipboard.writeText(children), toast('Copied'))}>Copy</button>
      {children}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(([v, l]) => (
        <button key={v} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

export function Checks({ scores }: { scores: { passed: boolean }[] }) {
  if (!scores?.length) return <span className="faint">—</span>;
  const ok = scores.filter((s) => s.passed).length;
  const all = ok === scores.length;
  return <span className={`badge ${all ? 'green' : 'red'}`}>{all ? '✓' : '✕'} {ok}/{scores.length}</span>;
}

export function PassBar({ passed, total }: { passed: number; total: number }) {
  return (
    <div className="row" style={{ gap: 8 }}>
      <div className="bar" style={{ flex: 1 }}><i style={{ width: total ? `${(passed / total) * 100}%` : 0 }} /></div>
      <span className="nowrap" style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{pct(passed, total)}</span>
    </div>
  );
}

/** Textarea that grows with its content; saves on blur. */
export function Cell({ value, onSave, placeholder }: { value: string; onSave: (v: string) => void; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <textarea
      className="cell-input"
      rows={1}
      value={v}
      placeholder={placeholder}
      ref={(el) => {
        if (el) {
          el.style.height = 'auto';
          el.style.height = `${el.scrollHeight}px`;
        }
      }}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v)}
    />
  );
}

/* ------------------------------ icons (stroke, 24px grid) ------------------------------ */

const I = (d: ReactNode) => (p: { size?: number }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" width={p.size} height={p.size}>{d}</svg>
);
export const Icon = {
  traces: I(<><path d="M4 6h10M4 12h16M4 18h7" /><circle cx="18" cy="6" r="2" /><circle cx="15" cy="18" r="2" /></>),
  datasets: I(<><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></>),
  evaluators: I(<><path d="M9 12l2 2 4-4" /><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" /></>),
  settings: I(<><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>),
  plus: I(<path d="M12 5v14M5 12h14" />),
  back: I(<path d="M15 18l-6-6 6-6" />),
  trash: I(<><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>),
  play: I(<path d="M7 5l12 7-12 7z" />),
  bolt: I(<path d="M13 3L5 14h6l-1 7 8-11h-6z" />),
};

export const Logo = () => (
  <svg viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="currentColor" /><path d="M6 20c3-6 7-9 10-9s7 3 10 9" fill="none" stroke="var(--surface)" strokeWidth="2.4" strokeLinecap="round" /><circle cx="16" cy="18" r="3.2" fill="#0a84ff" /></svg>
);
