import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BrainCircuit, CheckCircle2, Play, Square, XCircle } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { toast } from '@/components/ui/Toast';
import { datasetsService } from '@/services/datasetsService';
import { mlService, type TrainingJobStatus } from '@/services/mlService';
import { extractApiError, WS_BASE_URL } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

export default function AutoMLPage() {
  const queryClient = useQueryClient();
  const { accessToken, activeProjectId } = useAuthStore();

  const [selectedDsId, setSelectedDsId] = useState('');
  const [targetCol, setTargetCol] = useState('');
  const [taskType, setTaskType] = useState('binary_classification');
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [selectedAlgos, setSelectedAlgos] = useState<string[]>([]);
  const [testSize, setTestSize] = useState(0.2);
  const [cvFolds, setCvFolds] = useState(5);
  const [randomSeed, setRandomSeed] = useState(42);
  const [metric, setMetric] = useState('f1');
  const [searchBudget, setSearchBudget] = useState<'fast' | 'balanced' | 'advanced'>('fast');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobState, setJobState] = useState<TrainingJobStatus | null>(null);

  const { data: datasets = [] } = useQuery({
    queryKey: ['datasets', activeProjectId],
    queryFn: () => datasetsService.list(activeProjectId || undefined),
    enabled: Boolean(accessToken),
  });

  const dsId = selectedDsId || datasets[0]?.id || '';

  const { data: taskInfo } = useQuery({
    queryKey: ['ml-recommend-task', dsId, targetCol],
    queryFn: () => mlService.recommendTask(dsId, targetCol || undefined),
    enabled: Boolean(accessToken && dsId),
  });

  useEffect(() => {
    if (!taskInfo) return;
    setTaskType(taskInfo.recommended_task_type);
    const algos = taskInfo.available_algorithms[taskInfo.recommended_task_type] || [];
    setSelectedAlgos(algos.slice(0, 3));
    setSelectedFeatures(taskInfo.columns.filter((c) => c !== targetCol));
  }, [taskInfo, targetCol]);

  useEffect(() => {
    if (!activeJobId || !accessToken) return;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${WS_BASE_URL}/ws/jobs/${activeJobId}?token=${accessToken}`);
      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data);
        setJobState((prev) => ({ ...(prev || ({} as TrainingJobStatus)), ...msg }));
      };
    } catch {
      // Fallback polling below handles progress updates
    }

    const interval = setInterval(async () => {
      try {
        const latest = await mlService.getJob(activeJobId);
        setJobState(latest);
        if (['completed', 'failed', 'cancelled'].includes(latest.status)) {
          clearInterval(interval);
          queryClient.invalidateQueries({ queryKey: ['trained-models'] });
          queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
          if (latest.status === 'completed') {
            toast({ type: 'success', title: `Training finished (${latest.completed_models.length} models)` });
          }
        }
      } catch {
        clearInterval(interval);
      }
    }, 1200);

    return () => {
      clearInterval(interval);
      ws?.close();
    };
  }, [activeJobId, accessToken, queryClient]);

  const trainMutation = useMutation({
    mutationFn: () =>
      mlService.startTraining({
        dataset_id: dsId,
        task_type: taskType,
        target_column: taskType === 'clustering' ? null : targetCol,
        selected_features: selectedFeatures,
        algorithms: selectedAlgos,
        test_size: testSize,
        cv_folds: cvFolds,
        random_seed: randomSeed,
        metric,
        search_budget: searchBudget,
      }),
    onSuccess: (res) => {
      setActiveJobId(res.job_id);
      setJobState({
        id: res.job_id,
        dataset_id: dsId,
        project_id: '',
        task_type: taskType,
        target_column: targetCol,
        status: 'queued',
        current_algorithm: null,
        progress_pct: 0,
        elapsed_seconds: 0,
        error_message: null,
        completed_models: [],
        failed_models: [],
        model_ids: [],
      });
      toast({ type: 'info', title: 'AutoML training job queued' });
    },
    onError: (err) => toast({ type: 'error', title: 'Launch failed', description: extractApiError(err) }),
  });

  if (!accessToken) {
    return (
      <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
        Sign in and import or upload a dataset to launch AutoML training pipelines.
      </GlassCard>
    );
  }

  const availableAlgos = taskInfo?.available_algorithms[taskType] || [];
  const allColumns = taskInfo?.columns || [];

  const toggleAlgo = (algo: string) => {
    setSelectedAlgos((prev) =>
      prev.includes(algo) ? prev.filter((a) => a !== algo) : [...prev, algo]
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="cyan">Leakage-Free Scikit-learn Pipelines</Badge>
        <h1 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
          Autonomous ML Studio
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
          Configure preprocessing, cross-validation, and hyperparameter optimization with strict train-only fitting.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard className="p-5 lg:col-span-7 space-y-5">
          {/* Step 1 & 2 */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                1. Dataset
              </label>
              <select
                value={dsId}
                onChange={(e) => {
                  setSelectedDsId(e.target.value);
                  setTargetCol('');
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              >
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} (v{d.latest_version})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                2. Target Column
              </label>
              <select
                value={targetCol}
                onChange={(e) => setTargetCol(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              >
                <option value="">None (Unsupervised Clustering)</option>
                {allColumns.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Step 3 */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                3. ML Task Type
              </label>
              <select
                value={taskType}
                onChange={(e) => {
                  const next = e.target.value;
                  setTaskType(next);
                  setSelectedAlgos((taskInfo?.available_algorithms[next] || []).slice(0, 3));
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              >
                <option value="binary_classification">Binary Classification</option>
                <option value="multiclass_classification">Multiclass Classification</option>
                <option value="regression">Regression</option>
                <option value="clustering">Clustering</option>
                <option value="forecasting">Time-Series Forecasting</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                HPO Budget
              </label>
              <select
                value={searchBudget}
                onChange={(e) => setSearchBudget(e.target.value as 'fast' | 'balanced' | 'advanced')}
                className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              >
                <option value="fast">Fast (CV Baseline)</option>
                <option value="balanced">Balanced (RandomizedSearch)</option>
                <option value="advanced">Advanced (Grid / Optuna)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Evaluation Metric
              </label>
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              >
                <option value="f1">F1 Weighted</option>
                <option value="accuracy">Accuracy</option>
                <option value="roc_auc">ROC-AUC</option>
                <option value="r2">R-squared (Regression)</option>
                <option value="rmse">RMSE (Regression / Forecast)</option>
                <option value="mae">MAE</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3 text-xs">
            <div>
              <label className="text-slate-500">Test Split ({Math.round(testSize * 100)}%)</label>
              <input
                type="range"
                min={0.1}
                max={0.4}
                step={0.05}
                value={testSize}
                onChange={(e) => setTestSize(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </div>
            <div>
              <label className="text-slate-500">CV Folds ({cvFolds})</label>
              <input
                type="range"
                min={2}
                max={10}
                value={cvFolds}
                onChange={(e) => setCvFolds(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </div>
            <div>
              <label className="text-slate-500">Random Seed</label>
              <input
                type="number"
                value={randomSeed}
                onChange={(e) => setRandomSeed(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1120] px-2.5 py-1.5 text-sm"
              />
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Algorithms ({selectedAlgos.length} selected)
            </p>
            <div className="flex flex-wrap gap-2">
              {availableAlgos.map((algo) => {
                const active = selectedAlgos.includes(algo);
                return (
                  <button
                    key={algo}
                    type="button"
                    onClick={() => toggleAlgo(algo)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                        : 'border-slate-300 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    {algo.replace(/_/g, ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          <Button
            variant="primary"
            className="w-full"
            disabled={!dsId || selectedAlgos.length === 0}
            loading={trainMutation.isPending}
            onClick={() => trainMutation.mutate()}
          >
            <Play className="h-4 w-4" />
            Launch AutoML Training Job
          </Button>
        </GlassCard>

        {/* Live Training Monitor */}
        <GlassCard glowBorder className="p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <BrainCircuit className="h-5 w-5 text-[#00D4FF]" />
              Live Training Monitor
            </h2>
            {jobState && (
              <Badge
                variant={
                  jobState.status === 'completed'
                    ? 'emerald'
                    : jobState.status === 'failed'
                    ? 'rose'
                    : 'cyan'
                }
              >
                {jobState.status.toUpperCase()}
              </Badge>
            )}
          </div>

          {!jobState ? (
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Configure your AutoML pipeline and launch training to observe live WebSocket progress,
              elapsed duration, and model outcomes.
            </p>
          ) : (
            <div className="space-y-4 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span>Current: {jobState.current_algorithm || 'Initializing...'}</span>
                  <span>{jobState.progress_pct.toFixed(0)}% • {jobState.elapsed_seconds}s</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-[#00D4FF] to-[#8B5CF6] transition-all"
                    style={{ width: `${jobState.progress_pct}%` }}
                  />
                </div>
              </div>

              {['queued', 'running'].includes(jobState.status) && (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => mlService.cancelJob(jobState.id)}
                >
                  <Square className="h-3.5 w-3.5" />
                  Cancel Training Job
                </Button>
              )}

              {jobState.error_message && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-rose-300">
                  {jobState.error_message}
                </div>
              )}

              <div className="space-y-2">
                <p className="font-semibold text-slate-400">Completed Models ({jobState.completed_models.length})</p>
                {jobState.completed_models.map((m) => (
                  <div key={m} className="flex items-center gap-2 text-[#10B981]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{m}</span>
                  </div>
                ))}
              </div>

              {jobState.failed_models?.length > 0 && (
                <div className="space-y-1">
                  <p className="font-semibold text-rose-400">Failed Models</p>
                  {jobState.failed_models.map((f) => (
                    <div key={f.algorithm} className="flex items-center gap-2 text-rose-400">
                      <XCircle className="h-3.5 w-3.5" />
                      <span>{f.algorithm}: {f.error}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
