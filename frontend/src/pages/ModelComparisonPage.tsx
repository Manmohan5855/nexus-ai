import { lazy, Suspense, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Download, Trash2 } from 'lucide-react';
import {
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { toast } from '@/components/ui/Toast';
import { mlService, type TrainedModelItem } from '@/services/mlService';
import { useAuthStore } from '@/stores/authStore';

const PlotlyChart = lazy(() =>
  import('@/components/charts/PlotlyChart').then((m) => ({ default: m.PlotlyChart }))
);

export default function ModelComparisonPage() {
  const queryClient = useQueryClient();
  const { accessToken, activeProjectId } = useAuthStore();
  const [taskFilter, setTaskFilter] = useState<string>('');
  const [selectedModel, setSelectedModel] = useState<TrainedModelItem | null>(null);

  const { data: models = [], isLoading } = useQuery({
    queryKey: ['trained-models', activeProjectId, taskFilter],
    queryFn: () =>
      mlService.listModels({
        project_id: activeProjectId || undefined,
        task_type: taskFilter || undefined,
      }),
    enabled: Boolean(accessToken),
  });

  const deleteMutation = useMutation({
    mutationFn: mlService.deleteModel,
    onSuccess: () => {
      setSelectedModel(null);
      queryClient.invalidateQueries({ queryKey: ['trained-models'] });
      toast({ type: 'success', title: 'Model deleted' });
    },
  });

  if (!accessToken) {
    return (
      <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
        Sign in and train models in AutoML Studio to compare compatible algorithms.
      </GlassCard>
    );
  }

  const activeTask = taskFilter || models[0]?.task_type || '';
  const compatibleModels = models.filter((m) => !activeTask || m.task_type === activeTask);

  const radarData = compatibleModels.slice(0, 5).map((m) => ({
    algorithm: m.algorithm,
    accuracy: Number(m.test_metrics.accuracy ?? m.test_metrics.r2 ?? m.test_metrics.silhouette ?? 0),
    f1: Number(m.test_metrics.f1_weighted ?? m.test_metrics.r2 ?? 0),
    precision: Number(m.test_metrics.precision_weighted ?? 0),
    recall: Number(m.test_metrics.recall_weighted ?? 0),
  }));

  const metricKeys = Array.from(
    new Set(compatibleModels.flatMap((m) => Object.keys(m.test_metrics)))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Model Comparison Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
            Leaderboard comparing only compatible models solving the same task, distinguishing CV vs. held-out test metrics.
          </p>
        </div>

        <select
          value={activeTask}
          onChange={(e) => setTaskFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
        >
          <option value="binary_classification">Binary Classification</option>
          <option value="multiclass_classification">Multiclass Classification</option>
          <option value="regression">Regression</option>
          <option value="clustering">Clustering</option>
          <option value="forecasting">Forecasting</option>
        </select>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : compatibleModels.length === 0 ? (
        <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
          No trained models for this task yet. Launch an AutoML job first.
        </GlassCard>
      ) : (
        <>
          <GlassCard className="p-5 overflow-x-auto">
            <h2 className="font-display text-lg font-semibold mb-4">Model Leaderboard</h2>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 dark:bg-[#0B1120]">
                <tr>
                  <th className="px-3 py-2">Algorithm</th>
                  <th className="px-3 py-2">Validation (CV)</th>
                  {metricKeys.map((k) => (
                    <th key={k} className="px-3 py-2">Test {k}</th>
                  ))}
                  <th className="px-3 py-2">Duration</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {compatibleModels.map((m) => (
                  <tr
                    key={m.id}
                    onClick={() => setSelectedModel(m)}
                    className="cursor-pointer hover:bg-slate-100/50 dark:hover:bg-white/5"
                  >
                    <td className="px-3 py-2.5 font-semibold">
                      <div className="flex items-center gap-2">
                        <span>{m.algorithm}</span>
                        {m.is_recommended && (
                          <Badge variant="emerald">
                            <Award className="h-3 w-3" />
                            Recommended
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      {Object.entries(m.cv_metrics)
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(', ')}
                    </td>
                    {metricKeys.map((k) => (
                      <td key={k} className="px-3 py-2.5 font-mono">
                        {m.test_metrics[k] ?? '--'}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 font-mono">{m.training_duration_sec}s</td>
                    <td className="px-3 py-2.5">
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            mlService.downloadModel(m.id, m.algorithm);
                          }}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-500"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteMutation.mutate(m.id);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </GlassCard>

          <div className="grid gap-6 lg:grid-cols-2">
            <GlassCard className="p-5">
              <h2 className="font-display text-lg font-semibold mb-3">Multi-Metric Radar Comparison</h2>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData}>
                    <PolarGrid stroke="#334155" />
                    <PolarAngleAxis dataKey="algorithm" stroke="#94A3B8" fontSize={11} />
                    <Radar name="Primary" dataKey="accuracy" stroke="#00D4FF" fill="#00D4FF" fillOpacity={0.35} />
                    <Radar name="F1" dataKey="f1" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.25} />
                    <Tooltip />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>

            <GlassCard className="p-5">
              <h2 className="font-display text-lg font-semibold mb-3">
                3D Performance vs. Training Time
              </h2>
              <Suspense fallback={<Skeleton className="h-72 w-full" />}>
                <PlotlyChart
                  height={280}
                  data={[
                    {
                      type: 'scatter3d',
                      mode: 'markers+text',
                      x: compatibleModels.map((m) => Object.values(m.cv_metrics)[0] ?? 0),
                      y: compatibleModels.map((m) => Object.values(m.test_metrics)[0] ?? 0),
                      z: compatibleModels.map((m) => m.training_duration_sec),
                      text: compatibleModels.map((m) => m.algorithm),
                      marker: { size: 7, color: '#00D4FF' },
                    },
                  ]}
                  layout={{
                    scene: {
                      xaxis: { title: 'CV Score' },
                      yaxis: { title: 'Test Score' },
                      zaxis: { title: 'Duration (s)' },
                    },
                  }}
                />
              </Suspense>
            </GlassCard>
          </div>

          {selectedModel && (
            <GlassCard className="p-5">
              <h3 className="font-display text-base font-semibold">
                Selected Model Diagnostics: {selectedModel.algorithm}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Best hyperparameters: {JSON.stringify(selectedModel.hyperparams.best_params)}
              </p>
            </GlassCard>
          )}
        </>
      )}
    </div>
  );
}
