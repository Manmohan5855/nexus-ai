import { useEffect, useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { refreshAccessToken } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';
import { Skeleton } from '@/components/ui/Skeleton';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const accessToken = useAuthStore((s) => s.accessToken);
  const demoMode = useUIStore((s) => s.demoMode);
  const setDemoMode = useUIStore((s) => s.setDemoMode);
  const [checking, setChecking] = useState(!accessToken && !demoMode);

  useEffect(() => {
    if (searchParams.get('demo') === '1') {
      setDemoMode(true);
      setChecking(false);
      return;
    }
    if (accessToken || demoMode) {
      setChecking(false);
      return;
    }
    let mounted = true;
    refreshAccessToken().finally(() => {
      if (mounted) setChecking(false);
    });
    return () => {
      mounted = false;
    };
  }, [accessToken, demoMode, searchParams, setDemoMode]);

  if (checking) {
    return (
      <div className="min-h-screen bg-[#050816] p-8 space-y-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!accessToken && !demoMode && searchParams.get('demo') !== '1') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}
