import { useEffect, useState } from 'react';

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

