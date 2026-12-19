import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import './styles.css';
import { Icon, Logo, Toaster, useData } from './ui';
import { Traces } from './pages/Traces';
import { TraceDetail } from './pages/TraceDetail';
import { Datasets } from './pages/Datasets';
import { DatasetDetail } from './pages/DatasetDetail';
import { RunDetail } from './pages/RunDetail';
import { Evaluators } from './pages/Evaluators';
import { Settings } from './pages/Settings';

function Sidebar() {
  const { data } = useData<any>('/overview', 10000);
  const link = (to: string, icon: React.ReactNode, label: string, count?: number) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
      {icon}
      {label}
      {count != null && <span className="nav-count">{count}</span>}
    </NavLink>
  );
  return (
    <aside className="sidebar">
      <div className="brand"><Logo />Ovra</div>
      {link('/', <Icon.traces />, 'Traces', data?.last24h?.traces ?? undefined)}
      {link('/datasets', <Icon.datasets />, 'Datasets', data?.counts?.datasets)}
      {link('/evaluators', <Icon.evaluators />, 'Evaluators', data?.counts?.evaluators)}
      {link('/settings', <Icon.settings />, 'Connect & keys')}
      <div className="sidebar-foot"><span className="dot" /> Running locally</div>
    </aside>
  );
}

function App() {
  return (
    <BrowserRouter>
      <div className="shell">
        <Sidebar />
        <main className="main">
          <Routes>
            <Route path="/" element={<Traces />} />
            <Route path="/traces/:id" element={<TraceDetail />} />
            <Route path="/datasets" element={<Datasets />} />
            <Route path="/datasets/:id" element={<DatasetDetail />} />
            <Route path="/runs/:id" element={<RunDetail />} />
            <Route path="/evaluators" element={<Evaluators />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
        </main>
      </div>
      <Toaster />
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
