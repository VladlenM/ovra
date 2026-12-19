import { ReactNode } from 'react';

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

