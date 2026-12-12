import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { GlassCard } from '@/components/ui/GlassCard';
import { Badge } from '@/components/ui/Badge';
import { mlService } from '@/services/mlService';
import { useAuthStore } from '@/stores/authStore';

export default function ExplainableAIPage() {
  const { accessToken, activeProjectId } = useAuthStore();
  const [modelId, setModelId] = useState('');
  const [rowIndex, setRowIndex] = useState(0);

  const { data: models = [] } = useQuery({
    queryKey: ['trained-models', activeProjectId],
    queryFn: () => mlService.listModels({ project_id: activeProjectId || undefined }),
    enabled: Boolean(accessToken),
  });
  const activeModelId = modelId || models[0]?.id || '';
  const { data: explanation } = useQuery({
    queryKey: ['explanation', activeModelId, rowIndex],
    queryFn: () => mlService.explainModel(activeModelId, rowIndex),
    enabled: Boolean(accessToken && activeModelId),
  });

  if (!accessToken) {
    return <GlassCard className="p-8 text-center text-sm">Sign in and train a model to view explanations.</GlassCard>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <Badge variant="violet">Explainable AI</Badge>
          <h1 className="mt-2 font-display text-2xl font-bold">Model Interpretability</h1>
        </div>
        <div className="flex gap-2">
          <select value={activeModelId} onChange={(e) => setModelId(e.target.value)} className="rounded-xl border px-3 py-2 text-sm dark:bg-[#0B1120]">
            {models.map((m) => <option key={m.id} value={m.id}>{m.algorithm} ({m.task_type})</option>)}
          </select>
          <input type="number" min={0} max={99} value={rowIndex} onChange={(e) => setRowIndex(Number(e.target.value))} className="w-20 rounded-xl border px-3 py-2 text-sm dark:bg-[#0B1120]" />
        </div>
      </div>

      {!models.length ? (
        <GlassCard className="p-8 text-center text-sm">No trained models are available. Train a model in AutoML Studio.</GlassCard>
      ) : !explanation ? (
        <GlassCard className="p-8 text-center text-sm">Computing bounded explanation...</GlassCard>
      ) : !explanation.supported ? (
        <GlassCard className="p-8 text-center text-sm">{explanation.message}</GlassCard>
      ) : (
        <>
          <GlassCard className="p-5">
            <p className="text-sm">{explanation.plain_language_summary}</p>
            <p className="mt-3 text-xs text-amber-500">{explanation.disclaimer}</p>
          </GlassCard>
          <div className="grid gap-6 lg:grid-cols-2">
            <GlassCard className="p-5">
              <h2 className="mb-4 font-display text-lg font-semibold">Global Feature Importance</h2>
              <div className="space-y-2">
                {explanation.global_importance?.map((item) => (
                  <div key={item.feature}>
                    <div className="mb-1 flex justify-between text-xs"><span>{item.feature}</span><span className="font-mono">{item.importance.toFixed(4)}</span></div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-2 rounded-full bg-[#00D4FF]" style={{ width: `${Math.min(100, item.importance * 100)}%` }} /></div>
                  </div>
                ))}
              </div>
            </GlassCard>
            <GlassCard className="p-5">
              <h2 className="mb-4 font-display text-lg font-semibold">Local Prediction Attributions</h2>
              <div className="space-y-2">
                {explanation.local_waterfall?.map((item) => (
                  <div key={item.feature} className="flex justify-between border-b border-slate-200 py-2 text-xs dark:border-slate-800">
                    <span>{item.feature}</span><span className={`font-mono ${item.shap_value >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{item.shap_value.toFixed(4)}</span>
                  </div>
                ))}
              </div>
            </GlassCard>
          </div>
        </>
      )}
    </div>
  );
}
