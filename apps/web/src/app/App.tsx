import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Toaster } from '@/components/ui';
import { DashboardPage } from '@/features/dashboard/pages/DashboardPage';
import { DatasetDetailPage } from '@/features/datasets/pages/DatasetDetailPage';
import { DatasetsPage } from '@/features/datasets/pages/DatasetsPage';
import { EvaluatorsPage } from '@/features/evaluators/pages/EvaluatorsPage';
import { ComparePage } from '@/features/runs/pages/ComparePage';
import { RunDetailPage } from '@/features/runs/pages/RunDetailPage';
import { SettingsPage } from '@/features/settings/pages/SettingsPage';
import { TraceDetailPage } from '@/features/traces/pages/TraceDetailPage';
import { TracesPage } from '@/features/traces/pages/TracesPage';
import { Sidebar } from './layout/Sidebar';

export function App() {
  return (
    <BrowserRouter>
      <div className="shell">
        <Sidebar />
        <main className="main">
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/traces" element={<TracesPage />} />
            <Route path="/traces/:id" element={<TraceDetailPage />} />
            <Route path="/datasets" element={<DatasetsPage />} />
            <Route path="/datasets/:id" element={<DatasetDetailPage />} />
            <Route path="/datasets/:id/compare" element={<ComparePage />} />
            <Route path="/runs/:id" element={<RunDetailPage />} />
            <Route path="/evaluators" element={<EvaluatorsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </main>
      </div>
      <Toaster />
    </BrowserRouter>
  );
}
