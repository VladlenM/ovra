import { useEffect, useState } from 'react';

/** Free JSON (or plain text) for answers without a schema. Valid JSON is stored as JSON, anything else as text. */
export function JsonBox({ value, onChange, placeholder, rows = 4 }: { value: unknown; onChange: (v: unknown) => void; placeholder?: string; rows?: number }) {
  const show = (v: unknown) => (v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v, null, 2));
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [JSON.stringify(value)]);
  const commit = () => {
    const t = text.trim();
    if (!t) return onChange(null);
    try {
      onChange(JSON.parse(t));
    } catch {
      onChange(t);
    }
  };
  return <textarea className="textarea mono json-box" rows={rows} spellCheck={false} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} />;
}
