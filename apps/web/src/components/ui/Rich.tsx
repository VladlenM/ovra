import { Fragment } from 'react';

/**
 * Model answers often use a little Markdown. Show **bold** and *italic* as such (and drop the
 * asterisks) without rendering HTML from the answer. Anything else stays plain text.
 */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*\n]+\*\*|(?<![\w*])\*[^*\n]+\*(?![\w*]))/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong>
          : p.startsWith('*') && p.endsWith('*') && p.length > 2 ? <em key={i}>{p.slice(1, -1)}</em>
            : <Fragment key={i}>{p}</Fragment>,
      )}
    </>
  );
}
