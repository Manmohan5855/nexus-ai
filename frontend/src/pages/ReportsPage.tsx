import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { datasetsService } from '@/services/datasetsService';
import { mlService } from '@/services/mlService';
import { workspaceService } from '@/services/workspaceService';
import { useAuthStore } from '@/stores/authStore';

export default function ReportsPage() {
  const { accessToken, activeProjectId } = useAuthStore();
  const queryClient = useQueryClient();
  const [datasetId, setDatasetId] = useState('');
  const [modelId, setModelId] = useState('');
  const [format, setFormat] = useState<'pdf' | 'csv' | 'json' | 'xlsx'>('pdf');
  const { data: datasets = [] } = useQuery({ queryKey: ['datasets', activeProjectId], queryFn: () => datasetsService.list(activeProjectId || undefined), enabled: Boolean(accessToken) });
  const { data: models = [] } = useQuery({ queryKey: ['trained-models', activeProjectId], queryFn: () => mlService.listModels({ project_id: activeProjectId || undefined }), enabled: Boolean(accessToken) });
  const { data: reports = [] } = useQuery({ queryKey: ['reports', activeProjectId], queryFn: () => workspaceService.listReports(activeProjectId || undefined), enabled: Boolean(accessToken) });
  const generate = useMutation({
    mutationFn: () => workspaceService.createReport({
      project_id: activeProjectId!,
      dataset_id: datasetId || datasets[0]?.id,
      model_id: modelId || undefined,
      title: 'NEXUS AI Analysis Report',
      report_format: format,
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reports', activeProjectId] }),
  });

  return (
    <div className="space-y-6">
      <div><h1 className="font-display text-2xl font-bold">Reports</h1><p className="mt-1 text-sm text-slate-500">Generate professional PDF, CSV, JSON, or XLSX exports.</p></div>
      <GlassCard className="grid gap-3 p-5 sm:grid-cols-4">
        <select value={datasetId || datasets[0]?.id || ''} onChange={(e) => setDatasetId(e.target.value)} className="rounded-xl border px-3 py-2 text-sm dark:bg-[#0B1120]"><option value="">No dataset</option>{datasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <select value={modelId} onChange={(e) => setModelId(e.target.value)} className="rounded-xl border px-3 py-2 text-sm dark:bg-[#0B1120]"><option value="">No model</option>{models.map((m) => <option key={m.id} value={m.id}>{m.algorithm}</option>)}</select>
        <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)} className="rounded-xl border px-3 py-2 text-sm dark:bg-[#0B1120]"><option value="pdf">PDF</option><option value="csv">CSV</option><option value="json">JSON</option><option value="xlsx">XLSX</option></select>
        <Button variant="primary" loading={generate.isPending} disabled={!activeProjectId} onClick={() => generate.mutate()}><FileText className="mr-2 h-4 w-4" />Generate</Button>
      </GlassCard>
      <div className="grid gap-3">
        {reports.map((report) => (
          <GlassCard key={report.id} className="flex items-center justify-between p-4">
            <div><p className="font-semibold">{report.title}</p><p className="text-xs text-slate-500">{report.report_format.toUpperCase()} - {new Date(report.created_at).toLocaleString()}</p></div>
            <Button variant="ghost" onClick={() => workspaceService.downloadReport(report.id, report.title)}><Download className="h-4 w-4" /></Button>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
