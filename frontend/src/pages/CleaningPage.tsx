import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Play, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { toast } from '@/components/ui/Toast';
import { datasetsService, type CleaningComparison, type CleaningStep } from '@/services/datasetsService';
import { extractApiError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

export default function CleaningPage() {
  const queryClient = useQueryClient();
  const { accessToken, activeProjectId } = useAuthStore();
  const [selectedDsId, setSelectedDsId] = useState<string>('');
  const [steps, setSteps] = useState<CleaningStep[]>([]);
  const [previewResult, setPreviewResult] = useState<CleaningComparison | null>(null);

  const [opType, setOpType] = useState('impute');
  const [targetCol, setTargetCol] = useState('');
  const [strategy, setStrategy] = useState('median');
  const [outlierMethod, setOutlierMethod] = useState('iqr');
  const [outlierAction, setOutlierAction] = useState('clip');
  const [scaler, setScaler] = useState('standard');
  const [encoding, setEncoding] = useState('onehot');
  const [newColName, setNewColName] = useState('');
  const [castType, setCastType] = useState('numeric');

  const { data: datasets = [] } = useQuery({
    queryKey: ['datasets', activeProjectId],
    queryFn: () => datasetsService.list(activeProjectId || undefined),
    enabled: Boolean(accessToken),
  });

  const dsId = selectedDsId || datasets[0]?.id || '';

  const { data: profileData } = useQuery({
    queryKey: ['dataset-profile', dsId],
    queryFn: () => datasetsService.profile(dsId),
    enabled: Boolean(accessToken && dsId),
  });

  const { data: history = [] } = useQuery({
    queryKey: ['cleaning-history', dsId],
    queryFn: () => datasetsService.cleaningHistory(dsId),
    enabled: Boolean(accessToken && dsId),
  });

  const previewMutation = useMutation({
    mutationFn: () => datasetsService.previewCleaning(dsId, steps),
    onSuccess: (res) => {
      setPreviewResult(res);
      toast({ type: 'info', title: 'Cleaning preview generated' });
    },
    onError: (err) => toast({ type: 'error', title: 'Preview failed', description: extractApiError(err) }),
  });

  const applyMutation = useMutation({
    mutationFn: () => datasetsService.applyCleaning(dsId, steps),
    onSuccess: (res) => {
      setSteps([]);
      setPreviewResult(null);
      queryClient.invalidateQueries({ queryKey: ['datasets'] });
      queryClient.invalidateQueries({ queryKey: ['dataset-profile', dsId] });
      queryClient.invalidateQueries({ queryKey: ['dataset-preview', dsId] });
      queryClient.invalidateQueries({ queryKey: ['cleaning-history', dsId] });
      toast({
        type: 'success',
        title: `Created cleaned version v${res.version_number}`,
        description: `Quality score: ${res.profile.quality_score}%`,
      });
    },
    onError: (err) => toast({ type: 'error', title: 'Apply failed', description: extractApiError(err) }),
  });

  const undoMutation = useMutation({
    mutationFn: () => datasetsService.undoCleaning(dsId),
    onSuccess: (res) => {
      setPreviewResult(null);
      queryClient.invalidateQueries({ queryKey: ['datasets'] });
      queryClient.invalidateQueries({ queryKey: ['dataset-profile', dsId] });
      queryClient.invalidateQueries({ queryKey: ['cleaning-history', dsId] });
      toast({ type: 'success', title: `Restored dataset to version v${res.restored_version}` });
    },
    onError: (err) => toast({ type: 'error', title: 'Undo failed', description: extractApiError(err) }),
  });

  const addStep = () => {
    const cols = targetCol ? [targetCol] : [];
    let params: Record<string, unknown> = {};
    if (opType === 'impute') params = { columns: cols, strategy };
    else if (opType === 'outliers') params = { columns: cols, method: outlierMethod, action: outlierAction };
    else if (opType === 'scale') params = { columns: cols, scaler };
    else if (opType === 'encode') params = { columns: cols, encoding };
    else if (opType === 'trim_whitespace') params = { columns: cols };
    else if (opType === 'normalize_case') params = { columns: cols, mode: 'title' };
    else if (opType === 'cast_type') params = { columns: cols, target_type: castType };
    else if (opType === 'rename_column') params = { old_name: targetCol, new_name: newColName };

    setSteps((prev) => [...prev, { operation: opType, params }]);
  };

  const loadRecommended = () => {
    if (!profileData?.recommended_cleaning_plan?.length) {
      toast({ type: 'info', title: 'Dataset already looks clean!' });
      return;
    }
    setSteps(
      profileData.recommended_cleaning_plan.map((item) => ({
        operation: item.operation,
        params: item.params,
      }))
    );
  };

  if (!accessToken) {
    return (
      <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
        Sign in and upload a dataset to use the versioned Data Cleaning Engine.
      </GlassCard>
    );
  }

  const columns = profileData?.profile.columns.map((c) => c.name) || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Data Quality & Cleaning Engine
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
            Build reversible Pandas & Scikit-learn cleaning pipelines with before/after quality previews.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={dsId}
            onChange={(e) => {
              setSelectedDsId(e.target.value);
              setPreviewResult(null);
            }}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} (v{d.latest_version} • {d.quality_score?.toFixed(1)}%)
              </option>
            ))}
          </select>
          <Button variant="outline" size="sm" onClick={() => undoMutation.mutate()} disabled={!dsId}>
            <RotateCcw className="h-4 w-4" />
            Undo Last Version
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard className="p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Pipeline Builder</h2>
            <Button size="sm" variant="outline" onClick={loadRecommended}>
              <Sparkles className="h-3.5 w-3.5" />
              Auto-Suggest
            </Button>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-500">Operation</label>
              <select
                value={opType}
                onChange={(e) => setOpType(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              >
                <option value="impute">Missing Value Imputation / Row Removal</option>
                <option value="drop_duplicates">Remove Duplicate Rows</option>
                <option value="trim_whitespace">Trim Whitespace</option>
                <option value="normalize_case">Normalize Category Case</option>
                <option value="outliers">Outlier Detection & Handling</option>
                <option value="scale">Numerical Scaling</option>
                <option value="encode">Categorical Encoding</option>
                <option value="cast_type">Data Type Correction</option>
                <option value="rename_column">Rename Column</option>
              </select>
            </div>

            {opType !== 'drop_duplicates' && (
              <div>
                <label className="text-xs font-medium text-slate-500">Target Column (empty = all applicable)</label>
                <select
                  value={targetCol}
                  onChange={(e) => setTargetCol(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
                >
                  <option value="">All applicable columns</option>
                  {columns.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}

            {opType === 'impute' && (
              <select
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              >
                <option value="median">Median</option>
                <option value="mean">Mean</option>
                <option value="mode">Mode</option>
                <option value="constant">Constant ("Unknown")</option>
                <option value="ffill">Forward Fill</option>
                <option value="bfill">Backward Fill</option>
                <option value="drop_rows">Drop Rows with Missing</option>
              </select>
            )}

            {opType === 'outliers' && (
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={outlierMethod}
                  onChange={(e) => setOutlierMethod(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
                >
                  <option value="iqr">IQR (1.5×)</option>
                  <option value="zscore">Z-Score (3σ)</option>
                  <option value="isolation_forest">Isolation Forest</option>
                </select>
                <select
                  value={outlierAction}
                  onChange={(e) => setOutlierAction(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
                >
                  <option value="clip">Clip / Winsorize</option>
                  <option value="remove">Remove Rows</option>
                </select>
              </div>
            )}

            {opType === 'scale' && (
              <select
                value={scaler}
                onChange={(e) => setScaler(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              >
                <option value="standard">StandardScaler</option>
                <option value="minmax">MinMaxScaler</option>
                <option value="robust">RobustScaler</option>
              </select>
            )}

            {opType === 'encode' && (
              <select
                value={encoding}
                onChange={(e) => setEncoding(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              >
                <option value="onehot">One-Hot Encoding</option>
                <option value="ordinal">Ordinal Encoding</option>
              </select>
            )}

            {opType === 'cast_type' && (
              <select
                value={castType}
                onChange={(e) => setCastType(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              >
                <option value="numeric">Numeric</option>
                <option value="datetime">Datetime</option>
                <option value="boolean">Boolean</option>
                <option value="string">String</option>
              </select>
            )}

            {opType === 'rename_column' && (
              <input
                type="text"
                placeholder="New column name"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
              />
            )}

            <Button variant="secondary" className="w-full" onClick={addStep} disabled={!dsId}>
              Add Step to Pipeline
            </Button>
          </div>

          <div className="space-y-2 pt-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Queued Steps ({steps.length})
            </p>
            {steps.map((s, i) => (
              <div
                key={i}
                className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
              >
                <span>
                  <strong>{s.operation}</strong>{' '}
                  <span className="text-slate-500">{JSON.stringify(s.params)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSteps((prev) => prev.filter((_, idx) => idx !== i))}
                  className="text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              disabled={!dsId || steps.length === 0}
              loading={previewMutation.isPending}
              onClick={() => previewMutation.mutate()}
            >
              <Play className="h-3.5 w-3.5" />
              Preview Diff
            </Button>
            <Button
              variant="primary"
              className="flex-1"
              disabled={!dsId || steps.length === 0}
              loading={applyMutation.isPending}
              onClick={() => applyMutation.mutate()}
            >
              <Check className="h-3.5 w-3.5" />
              Approve & Apply
            </Button>
          </div>
        </GlassCard>

        <div className="lg:col-span-7 space-y-6">
          {previewResult && (
            <GlassCard glowBorder className="p-5 space-y-4">
              <h2 className="font-display text-lg font-semibold">Before vs. After Preview</h2>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                  <Badge variant="neutral">Before</Badge>
                  <p className="mt-2">Rows: <strong>{previewResult.before.rows}</strong></p>
                  <p>Missing Cells: <strong>{previewResult.before.missing_cells}</strong></p>
                  <p>Duplicates: <strong>{previewResult.before.duplicate_rows}</strong></p>
                  <p>Quality Score: <strong>{previewResult.before.quality_score}%</strong></p>
                </div>
                <div className="rounded-xl border border-[#10B981]/40 bg-[#10B981]/5 p-4">
                  <Badge variant="emerald">After</Badge>
                  <p className="mt-2">Rows: <strong>{previewResult.after.rows}</strong></p>
                  <p>Missing Cells: <strong>{previewResult.after.missing_cells}</strong></p>
                  <p>Duplicates: <strong>{previewResult.after.duplicate_rows}</strong></p>
                  <p>Quality Score: <strong>{previewResult.after.quality_score}%</strong></p>
                </div>
              </div>
            </GlassCard>
          )}

          <GlassCard className="p-5">
            <h2 className="font-display text-lg font-semibold mb-3">Transformation History</h2>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                No transformations applied yet. Original v1 is preserved safely.
              </p>
            ) : (
              <div className="space-y-2">
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold">{h.operation_type}</p>
                      <p className="text-slate-500">{new Date(h.created_at).toLocaleString()}</p>
                    </div>
                    <Badge variant={h.is_reverted ? 'amber' : 'emerald'}>
                      {h.is_reverted ? 'Reverted' : 'Applied'}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      </div>
    </div>
  );
}
