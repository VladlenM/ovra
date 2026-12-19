import { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Icon, Logo } from '@/components/icons';
import { useData } from '@/lib/api-client';

export function Sidebar() {
  const { data } = useData<any>('/overview', 10000);
  const link = (to: string, icon: ReactNode, label: string, count?: number) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
      {icon}
      {label}
      {count != null && <span className="nav-count">{count}</span>}
    </NavLink>
  );
  return (
    <aside className="sidebar">
      <div className="brand"><Logo />Ovra</div>
      {link('/', <Icon.home />, 'Dashboard')}
      {link('/traces', <Icon.traces />, 'Traces', data?.last24h?.traces ?? undefined)}
      {link('/datasets', <Icon.datasets />, 'Datasets', data?.counts?.datasets)}
      {link('/evaluators', <Icon.evaluators />, 'Evaluators', data?.counts?.evaluators)}
      {link('/settings', <Icon.settings />, 'Connect & keys')}
      <div className="sidebar-foot"><span className="dot" /> Running locally</div>
    </aside>
  );
}
