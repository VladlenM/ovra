import { toast } from './Toaster';

export function Code({ children }: { children: string }) {
  return (
    <div className="code">
      <button className="copy" onClick={() => (navigator.clipboard.writeText(children), toast('Copied'))}>Copy</button>
      {children}
    </div>
  );
}

