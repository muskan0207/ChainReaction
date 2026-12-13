import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastContainer } from './components/ToastContainer';
import { useThemeSync } from './hooks/useThemeSync';
import { AppShell } from './layouts/AppShell';
import { useAuthStore } from './stores/useAuthStore';
import { useProjectStore } from './stores/useProjectStore';
import { useSettingsStore } from './stores/useSettingsStore';
import { useSimulationStore } from './stores/useSimulationStore';

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const WorkspacePage = lazy(() =>
  import('./pages/WorkspacePage').then((m) => ({ default: m.WorkspacePage }))
);
const TemplatesPage = lazy(() =>
  import('./pages/TemplatesPage').then((m) => ({ default: m.TemplatesPage }))
);
const SimulationPage = lazy(() =>
  import('./pages/SimulationPage').then((m) => ({ default: m.SimulationPage }))
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const WorkspaceAccessPage = lazy(() =>
  import('./pages/WorkspaceAccessPage').then((m) => ({
    default: m.WorkspaceAccessPage,
  }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-slate-50 dark:bg-[#0B0D12]">
      <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-[#94A3B8]">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#6366F1] border-t-transparent" />
        <span>Loading view…</span>
      </div>
    </div>
  );
}

function AppBootstrap() {
  const initializeProjects = useProjectStore((s) => s.initialize);
  const hydrateSettings = useSettingsStore((s) => s.hydrate);
  const hydrateSimulations = useSimulationStore((s) => s.hydrate);
  const restoreSession = useAuthStore((s) => s.restoreSession);
  const apiBaseUrl = useAuthStore((s) => s.apiBaseUrl);

  useEffect(() => {
    hydrateSettings();
    initializeProjects();
    hydrateSimulations();
    if (apiBaseUrl) {
      void restoreSession();
    }
  }, [hydrateSettings, initializeProjects, hydrateSimulations, restoreSession, apiBaseUrl]);

  useThemeSync();
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <AppBootstrap />
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/app" element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="workspace" element={<WorkspacePage />} />
            <Route path="workspace/:projectId" element={<WorkspacePage />} />
            <Route path="templates" element={<TemplatesPage />} />
            <Route path="simulation" element={<SimulationPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="team" element={<WorkspaceAccessPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <ToastContainer />
    </BrowserRouter>
  );
}
