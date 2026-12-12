import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Play } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { datasetsService } from '@/services/datasetsService';
import { workspaceService, type AutonomousRun } from '@/services/workspaceService';
import { useAuthStore } from '@/stores/authStore';
import { useQuery } from '@tanstack/react-query';

export default function AutonomousPage() {
  const { accessToken, activeProjectId } = useAuthStore();
  const [datasetId, setDatasetId] = useState('');
  const [run, setRun] = useState<AutonomousRun | null>(null);
  const { data: datasets = [] } = useQuery({
    queryKey: ['datasets', activeProjectId],
    queryFn: () => datasetsService.list(activeProjectId || undefined),
    enabled: Boolean(accessToken),
  });
  const start = useMutation({
    mutationFn: () => workspaceService.createAutonomousRun({ project_id: activeProjectId!, dataset_id: datasetId || datasets[0].id }),
    onSuccess: setRun,
  });
  const approve = useMutation({
    mutationFn: () => workspaceService.approveAutonomousRun(run!.id),
    onSuccess: setRun,
  });

  return (
    <div className="space-y-6">
      <div><h1 className="font-display text-2xl font-bold">Autonomous Analysis</h1><p className="mt-1 text-sm text-slate-500">12-stage workflow with explicit cleaning approval.</p></div>
      <GlassCard className="flex flex-wrap items-end gap-3 p-5">
        <div className="flex-1">
          <label className="mb-1 block text-xs font-medium">Dataset</label>
          <select value={datasetId || datasets[0]?.id || ''} onChange={(e) => setDatasetId(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-sm dark:bg-[#0B1120]">
            {datasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <Button variant="primary" loading={start.isPending} disabled={!activeProjectId || !datasets.length} onClick={() => start.mutate()}><Play className="mr-2 h-4 w-4" />Start Workflow</Button>
        {run && run.status === 'awaiting_approval' && <Button variant="outline" loading={approve.isPending} onClick={() => approve.mutate()}><CheckCircle2 className="mr-2 h-4 w-4" />Approve Remaining Stages</Button>}
      </GlassCard>
      {run && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {run.stages.map((stage) => (
            <GlassCard key={stage.name} className="p-4">
              <p className="text-sm font-semibold">{stage.name}</p>
              <p className={`mt-2 text-xs ${stage.status === 'completed' ? 'text-emerald-500' : stage.status === 'awaiting_approval' ? 'text-amber-500' : 'text-slate-500'}`}>{stage.status}</p>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
