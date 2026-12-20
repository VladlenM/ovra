import type { ReactNode } from 'react';

export function Page({ title, subtitle, actions, crumb, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; crumb?: ReactNode; children: ReactNode }) {
  return (
    <div className="page">
      {crumb && <div className="page-crumb">{crumb}</div>}
      <div className="page-head">
        <div className="page-title">
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
