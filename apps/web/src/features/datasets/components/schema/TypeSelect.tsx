import { useEffect, useMemo, useRef, useState } from 'react';
import type { FieldType } from '../../types';

/** Searchable list of field types. Shows the zod each one becomes. */
export function TypeSelect({ types, value, onChange }: { types: FieldType[]; value: string; onChange: (type: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const current = types.find((t) => t.type === value);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? types.filter((t) => `${t.label} ${t.type} ${t.hint} ${t.zod}`.toLowerCase().includes(q)) : types;
  }, [types, query]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  useEffect(() => setActive(0), [query]);

  const pick = (t: FieldType) => {
    onChange(t.type);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="type-select" ref={box}>
      <button type="button" className={`type-select-btn ${current ? '' : 'empty'}`} onClick={() => setOpen(!open)}>
        <span>{current ? current.label : 'Choose type'}</span>
        {current && <code>{current.zod}</code>}
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M7 10l5 5 5-5" /></svg>
      </button>
      {open && (
        <div className="type-pop">
          <input
            className="input"
            autoFocus
            placeholder="Search types: email, date, list…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(a + 1, list.length - 1)));
              if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)));
              if (e.key === 'Enter' && list[active]) (e.preventDefault(), pick(list[active]));
              if (e.key === 'Escape') setOpen(false);
            }}
          />
          <div className="type-list">
            {list.map((t, i) => (
              <button type="button" key={t.type} className={`type-opt ${i === active ? 'on' : ''} ${t.type === value ? 'chosen' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => pick(t)}>
                <div><b>{t.label}</b><span>{t.hint}</span></div>
                <code>{t.zod}</code>
              </button>
            ))}
            {!list.length && <div className="faint" style={{ padding: 10 }}>No type matches “{query}”.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
