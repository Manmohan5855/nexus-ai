import { lazy, Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { Skeleton } from '@/components/ui/Skeleton';
import { ToastViewport } from '@/components/ui/Toast';

const LandingPage = lazy(() => import('@/pages/LandingPage'));
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/RegisterPage'));
const OverviewPage = lazy(() => import('@/pages/OverviewPage'));
const ProjectsPage = lazy(() => import('@/pages/ProjectsPage'));
const DatasetsPage = lazy(() => import('@/pages/DatasetsPage'));
const CleaningPage = lazy(() => import('@/pages/CleaningPage'));
const EdaPage = lazy(() => import('@/pages/EdaPage'));
const Studio3DPage = lazy(() => import('@/pages/Studio3DPage'));
const AutoMLPage = lazy(() => import('@/pages/AutoMLPage'));
const ModelComparisonPage = lazy(() => import('@/pages/ModelComparisonPage'));
const PredictionCenterPage = lazy(() => import('@/pages/PredictionCenterPage'));
const ActivityHistoryPage = lazy(() => import('@/pages/ActivityHistoryPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const AssistantPage = lazy(() => import('@/pages/AssistantPage'));
const ExplainableAIPage = lazy(() => import('@/pages/ExplainableAIPage'));
const AutonomousPage = lazy(() => import('@/pages/AutonomousPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function PageLoader() {
  return (
    <div className="p-6 space-y-4">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<OverviewPage />} />
              <Route path="projects" element={<ProjectsPage />} />
              <Route path="datasets" element={<DatasetsPage />} />
              <Route path="cleaning" element={<CleaningPage />} />
              <Route path="eda" element={<EdaPage />} />
              <Route path="studio-3d" element={<Studio3DPage />} />
              <Route path="automl" element={<AutoMLPage />} />
              <Route path="comparison" element={<ModelComparisonPage />} />
              <Route path="predictions" element={<PredictionCenterPage />} />
              <Route
                path="assistant"
                element={<AssistantPage />}
              />
              <Route
                path="explainable-ai"
                element={<ExplainableAIPage />}
              />
              <Route
                path="autonomous"
                element={<AutonomousPage />}
              />
              <Route
                path="reports"
                element={<ReportsPage />}
              />
              <Route path="activity" element={<ActivityHistoryPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <ToastViewport />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
