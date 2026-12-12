import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Play, Upload } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { toast } from '@/components/ui/Toast';
import { mlService } from '@/services/mlService';
import { extractApiError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

export default function PredictionCenterPage() {
  const { accessToken, activeProjectId } = useAuthStore();
  const [selectedModelId, setSelectedModelId] = useState('');
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [singleResult, setSingleResult] = useState<{
    prediction?: unknown;
    forecast?: unknown[];
    probabilities?: Record<string, number>;
    probability_disclaimer?: string | null;
  } | null>(null);
  const [batchResult, setBatchResult] = useState<{
    prediction_id: string;
    row_count: number;
    columns: string[];
    preview: Array<Record<string, unknown>>;
  } | null>(null);

  const { data: models = [] } = useQuery({
    queryKey: ['trained-models', activeProjectId],
    queryFn: () => mlService.listModels({ project_id: activeProjectId || undefined }),
    enabled: Boolean(accessToken),
  });

  const { data: history = [], refetch: refetchHistory } = useQuery({
    queryKey: ['predictions-history'],
    queryFn: mlService.listPredictions,
    enabled: Boolean(accessToken),
  });

  const activeModel = models.find((m) => m.id === selectedModelId) || models[0] || null;

  useEffect(() => {
    if (!activeModel) return;
    const defaults: Record<string, string> = {};
    for (const f of activeModel.feature_schema.features || []) {
      defaults[f.name] = f.default !== undefined && f.default !== null ? String(f.default) : '';
    }
    setFormValues(defaults);
    setSingleResult(null);
  }, [activeModel?.id]);

  const singleMutation = useMutation({
    mutationFn: () => mlService.predictSingle(activeModel!.id, formValues),
    onSuccess: (res) => {
      setSingleResult(res);
      refetchHistory();
      toast({ type: 'success', title: 'Prediction computed' });
    },
    onError: (err) => toast({ type: 'error', title: 'Prediction failed', description: extractApiError(err) }),
  });

  const batchMutation = useMutation({
    mutationFn: (file: File) => mlService.predictBatch(activeModel!.id, file),
    onSuccess: (res) => {
      setBatchResult(res);
      refetchHistory();
      toast({ type: 'success', title: `Batch predicted ${res.row_count} rows` });
    },
    onError: (err) => toast({ type: 'error', title: 'Batch failed', description: extractApiError(err) }),
  });

  if (!accessToken) {
    return (
      <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
        Sign in and train a model to generate single and batch predictions.
      </GlassCard>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Prediction Center
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
            Dynamic schema-validated single-record inference and batch CSV predictions.
          </p>
        </div>

        <select
          value={activeModel?.id || ''}
          onChange={(e) => setSelectedModelId(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
        >
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.algorithm} ({m.task_type}) {m.is_recommended ? '★' : ''}
            </option>
          ))}
        </select>
      </div>

      {!activeModel ? (
        <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
          No trained models available yet. Train one in AutoML Studio first.
        </GlassCard>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Dynamic Single-Record Form */}
          <GlassCard className="p-5 lg:col-span-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Single-Record Prediction</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {(activeModel.feature_schema.features || []).map((f) => (
                <div key={f.name}>
                  {f.kind === 'categorical' && f.categories && f.categories.length > 0 ? (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium uppercase tracking-wider text-slate-500">
                        {f.name}
                      </label>
                      <select
                        value={formValues[f.name] || ''}
                        onChange={(e) => setFormValues((v) => ({ ...v, [f.name]: e.target.value }))}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
                      >
                        {f.categories.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <Input
                      label={f.name}
                      type={f.kind === 'numerical' ? 'number' : 'text'}
                      step="any"
                      value={formValues[f.name] || ''}
                      onChange={(e) => setFormValues((v) => ({ ...v, [f.name]: e.target.value }))}
                    />
                  )}
                </div>
              ))}
            </div>

            <Button
              variant="primary"
              className="w-full"
              loading={singleMutation.isPending}
              onClick={() => singleMutation.mutate()}
            >
              <Play className="h-4 w-4" />
              Run Prediction
            </Button>

            {singleResult && (
              <div className="rounded-xl border border-[#00D4FF]/40 bg-[#00D4FF]/5 p-4 text-xs space-y-2">
                <Badge variant="cyan">Prediction Output</Badge>
                {singleResult.prediction !== undefined && (
                  <p className="font-display text-xl font-bold">{String(singleResult.prediction)}</p>
                )}
                {Array.isArray(singleResult.forecast) && (
                  <p className="font-mono">Forecast: {JSON.stringify(singleResult.forecast)}</p>
                )}
                {singleResult.probabilities && (
                  <div className="space-y-1">
                    {Object.entries(singleResult.probabilities as Record<string, number>).map(([k, v]) => (
                      <div key={k} className="flex justify-between font-mono">
                        <span>{k}</span>
                        <span>{(v * 100).toFixed(1)}%</span>
                      </div>
                    ))}
                    <p className="text-[11px] text-amber-400 pt-1">
                      {String(singleResult.probability_disclaimer)}
                    </p>
                  </div>
                )}
              </div>
            )}
          </GlassCard>

          {/* Batch CSV Prediction */}
          <GlassCard className="p-5 lg:col-span-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Batch CSV Prediction</h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Upload a CSV matching the trained pipeline's feature columns to score records in bulk.
            </p>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-500 p-6 text-xs hover:border-[#00D4FF]">
              <Upload className="h-4 w-4 text-[#00D4FF]" />
              <span>Select CSV for Batch Prediction</span>
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) batchMutation.mutate(f);
                  e.target.value = '';
                }}
              />
            </label>

            {batchResult && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Badge variant="emerald">Scored {batchResult.row_count} rows</Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => mlService.downloadBatchPrediction(batchResult.prediction_id)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download CSV
                  </Button>
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="font-display text-sm font-semibold">Recent Prediction History</h3>
              {history.slice(0, 6).map((h) => (
                <div key={h.id} className="flex items-center justify-between text-xs border border-slate-800 rounded-lg px-3 py-2">
                  <span>{h.mode.toUpperCase()} ({h.row_count} row{h.row_count > 1 ? 's' : ''})</span>
                  <span className="text-slate-500">{new Date(h.created_at).toLocaleTimeString()}</span>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
}
