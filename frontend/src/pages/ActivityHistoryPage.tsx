import { useQuery } from '@tanstack/react-query';
import { Activity } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { projectsService } from '@/services/projectsService';
import { useAuthStore } from '@/stores/authStore';

export default function ActivityHistoryPage() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['activity-logs'],
    queryFn: () => projectsService.listActivity(50),
    enabled: Boolean(accessToken),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
          Activity History
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
          Chronological audit trail of authentication, projects, dataset operations, training, and exports.
        </p>
      </div>

      {!accessToken ? (
        <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
          Sign in to view your workspace activity log.
        </GlassCard>
      ) : isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : logs.length === 0 ? (
        <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
          No recorded activities yet.
        </GlassCard>
      ) : (
        <GlassCard className="divide-y divide-slate-200 dark:divide-slate-800">
          {logs.map((entry) => (
            <div key={entry.id} className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm">
              <div className="flex items-center gap-3">
                <Activity className="h-4 w-4 text-[#00D4FF]" />
                <div>
                  <p className="font-medium">{entry.action.replace(/_/g, ' ')}</p>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    {entry.resource_type} {entry.resource_id ? `• ${entry.resource_id.slice(0, 8)}` : ''}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <Badge variant="neutral">{entry.resource_type}</Badge>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {new Date(entry.created_at).toLocaleString()}
                </p>
              </div>
            </div>
          ))}
        </GlassCard>
      )}
    </div>
  );
}
