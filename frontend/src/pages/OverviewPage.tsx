import { lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity,
  BrainCircuit,
  Database,
  FileText,
  FolderPlus,
  Sparkles,
  Upload,
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { AnimatedCounter } from '@/components/ui/AnimatedCounter';
import { Skeleton } from '@/components/ui/Skeleton';
import { projectsService } from '@/services/projectsService';
import { useAuthStore } from '@/stores/authStore';

const Analytics3DPreviewCanvas = lazy(() =>
  import('@/components/three/Analytics3DPreviewCanvas').then((m) => ({
    default: m.Analytics3DPreviewCanvas,
  }))
);

export default function OverviewPage() {
  const accessToken = useAuthStore((s) => s.accessToken);

  const { data: summary } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: projectsService.getDashboardSummary,
    enabled: Boolean(accessToken),
  });

  const stats = [
    { label: 'Total Datasets', value: summary?.total_datasets ?? 0, icon: Database, accent: 'text-[#00D4FF]' },
    { label: 'Records Analyzed', value: summary?.records_analyzed ?? 0, icon: Sparkles, accent: 'text-[#8B5CF6]' },
    { label: 'Trained Models', value: summary?.trained_models ?? 0, icon: BrainCircuit, accent: 'text-[#10B981]' },
    { label: 'Generated Reports', value: summary?.generated_reports ?? 0, icon: FileText, accent: 'text-[#00D4FF]' },
  ];

  const hasData = (summary?.total_datasets ?? 0) > 0 || (summary?.recent_projects.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Workspace Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
            Real-time summary of your authenticated projects, datasets, models, and analytical jobs.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/dashboard/projects">
            <Button variant="outline" size="sm">
              <FolderPlus className="h-4 w-4" />
              New Project
            </Button>
          </Link>
          <Link to="/dashboard/datasets">
            <Button variant="primary" size="sm">
              <Upload className="h-4 w-4" />
              Upload Dataset
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <GlassCard key={stat.label} className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                  {stat.label}
                </span>
                <Icon className={`h-4 w-4 ${stat.accent}`} />
              </div>
              <p className="mt-3 font-display text-3xl font-bold">
                <AnimatedCounter value={stat.value} />
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
                {stat.value > 0 ? 'Computed from workspace DB' : 'Awaiting dataset upload'}
              </p>
            </GlassCard>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard className="p-6 lg:col-span-7 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Recent Projects & Activities</h2>
              <Badge variant={hasData ? 'emerald' : 'neutral'}>
                {hasData ? 'Live Workspace' : 'Empty State'}
              </Badge>
            </div>

            {!hasData ? (
              <div className="mt-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
                <Activity className="mx-auto h-8 w-8 text-[#00D4FF]" />
                <h3 className="mt-3 font-display text-base font-semibold">
                  No datasets or models yet
                </h3>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                  NEXUS AI never fabricates statistics or model scores. Create a project and upload a
                  CSV, XLSX, JSON, or TSV dataset to see real quality scores, EDA charts, and AutoML metrics.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Link to="/dashboard/projects">
                    <Button variant="primary" size="sm">Create First Project</Button>
                  </Link>
                  <Link to="/dashboard/datasets">
                    <Button variant="outline" size="sm">Explore Sample Datasets</Button>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {summary?.recent_projects.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                        {p.description || 'Active project'}
                      </p>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      {new Date(p.updated_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </GlassCard>

        <GlassCard className="p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <Badge variant="cyan">Interactive WebGL</Badge>
              <h2 className="mt-2 font-display text-lg font-semibold">3D Analytics Preview</h2>
            </div>
            <Link to="/dashboard/studio-3d" className="text-xs font-medium text-[#00D4FF] hover:underline">
              Open Studio
            </Link>
          </div>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-[#94A3B8]">
            Simulated demonstration point cloud. Open 3D Studio to plot your uploaded features.
          </p>
          <div className="mt-4 h-60 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-[#050816]">
            <Suspense fallback={<Skeleton className="h-full w-full" />}>
              <Analytics3DPreviewCanvas className="h-full w-full" />
            </Suspense>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
