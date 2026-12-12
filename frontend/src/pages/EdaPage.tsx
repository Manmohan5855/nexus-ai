import { lazy, Suspense, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BarChart3, Download, Play, Sparkles } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { toast } from '@/components/ui/Toast';
import { datasetsService } from '@/services/datasetsService';
import { analyticsService, type EdaResponse, type VisualizationResponse } from '@/services/analyticsService';
import { extractApiError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';
import type { PlotlyChartHandle } from '@/components/charts/PlotlyChart';

const PlotlyChart = lazy(() =>
  import('@/components/charts/PlotlyChart').then((m) => ({ default: m.PlotlyChart }))
);

const CHART_TYPES_2D = [
  { value: 'histogram', label: 'Histogram' },
  { value: 'bar', label: 'Bar Chart' },
  { value: 'pie', label: 'Pie Chart' },
  { value: 'donut', label: 'Donut Chart' },
  { value: 'box', label: 'Box Plot' },
  { value: 'violin', label: 'Violin Plot' },
  { value: 'scatter', label: 'Scatter Plot' },
  { value: 'line', label: 'Line Chart' },
  { value: 'heatmap', label: 'Correlation Heatmap' },
  { value: 'density', label: 'Density Contour' },
  { value: 'pairwise', label: 'Pairwise Matrix' },
];

export default function EdaPage() {
  const { accessToken, activeProjectId } = useAuthStore();
  const chartRef = useRef<PlotlyChartHandle>(null);

  const [selectedDsId, setSelectedDsId] = useState('');
  const [edaReport, setEdaReport] = useState<EdaResponse | null>(null);
  const [chartType, setChartType] = useState('histogram');
  const [xCol, setXCol] = useState('');
  const [yCol, setYCol] = useState('');
  const [colorCol, setColorCol] = useState('');
  const [viz, setViz] = useState<VisualizationResponse | null>(null);

  const { data: datasets = [] } = useQuery({
    queryKey: ['datasets', activeProjectId],
    queryFn: () => datasetsService.list(activeProjectId || undefined),
    enabled: Boolean(accessToken),
  });

  const dsId = selectedDsId || datasets[0]?.id || '';

  const edaMutation = useMutation({
    mutationFn: () => analyticsService.runEda(dsId),
    onSuccess: (res) => {
      setEdaReport(res);
      const firstCol = res.descriptive_stats[0]?.column || '';
      const secondCol = res.descriptive_stats[1]?.column || firstCol;
      if (!xCol) setXCol(firstCol);
      if (!yCol) setYCol(secondCol);
      toast({ type: 'success', title: 'Automated EDA computed' });
    },
    onError: (err) => toast({ type: 'error', title: 'EDA failed', description: extractApiError(err) }),
  });

  const vizMutation = useMutation({
    mutationFn: (override?: Partial<{ chart_type: string; x?: string; y?: string; color?: string }>) =>
      analyticsService.generateVisualization({
        dataset_id: dsId,
        chart_type: override?.chart_type || chartType,
        x: override?.x || xCol || undefined,
        y: override?.y || yCol || undefined,
        color: override?.color || colorCol || undefined,
      }),
    onSuccess: (res) => setViz(res),
    onError: (err) => toast({ type: 'error', title: 'Chart error', description: extractApiError(err) }),
  });

  if (!accessToken) {
    return (
      <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
        Sign in and upload a dataset to compute automated Exploratory Data Analysis.
      </GlassCard>
    );
  }

  const columns = edaReport?.descriptive_stats.map((d) => d.column) || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Exploratory Data Analysis
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
            Automated descriptive statistics, correlation heatmaps, outlier checks, and interactive 2D charts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={dsId}
            onChange={(e) => {
              setSelectedDsId(e.target.value);
              setEdaReport(null);
              setViz(null);
            }}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <Button
            variant="primary"
            size="sm"
            disabled={!dsId}
            loading={edaMutation.isPending}
            onClick={() => edaMutation.mutate()}
          >
            <Play className="h-4 w-4" />
            Run Automated EDA
          </Button>
        </div>
      </div>

      {edaReport && (
        <>
          {edaReport.sampling.applied && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              Sampling disclosure: {edaReport.sampling.sample_rows} of {edaReport.sampling.total_rows} rows used for correlation & visual computation.
            </div>
          )}

          {/* Insights & Recommendations */}
          <div className="grid gap-6 lg:grid-cols-2">
            <GlassCard className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles className="h-4 w-4 text-[#00D4FF]" />
                <h2 className="font-display text-lg font-semibold">Rule-Based Statistical Insights</h2>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-[#94A3B8]">
                {edaReport.insights.map((ins, i) => (
                  <li key={i} className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2">
                    {ins}
                  </li>
                ))}
              </ul>
            </GlassCard>

            <GlassCard className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <BarChart3 className="h-4 w-4 text-[#8B5CF6]" />
                <h2 className="font-display text-lg font-semibold">Recommended Visualizations</h2>
              </div>
              <div className="space-y-2">
                {edaReport.recommended_charts.map((rec, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                  >
                    <div>
                      <Badge variant="cyan">{rec.chart_type}</Badge>
                      <span className="ml-2 text-slate-600 dark:text-[#94A3B8]">{rec.reason}</span>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setChartType(rec.chart_type);
                        if (rec.x) setXCol(rec.x);
                        if (rec.y) setYCol(rec.y);
                        if (rec.color) setColorCol(rec.color);
                        vizMutation.mutate(rec);
                      }}
                    >
                      Plot
                    </Button>
                  </div>
                ))}
              </div>
            </GlassCard>
          </div>

          {/* Interactive 2D Chart Builder */}
          <GlassCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold">Interactive 2D Chart Studio</h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={chartType}
                  onChange={(e) => setChartType(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs"
                >
                  {CHART_TYPES_2D.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
                <select
                  value={xCol}
                  onChange={(e) => setXCol(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs"
                >
                  {columns.map((c) => (
                    <option key={c} value={c}>X: {c}</option>
                  ))}
                </select>
                <select
                  value={yCol}
                  onChange={(e) => setYCol(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs"
                >
                  {columns.map((c) => (
                    <option key={c} value={c}>Y: {c}</option>
                  ))}
                </select>
                <select
                  value={colorCol}
                  onChange={(e) => setColorCol(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs"
                >
                  <option value="">Group: None</option>
                  {columns.map((c) => (
                    <option key={c} value={c}>Group: {c}</option>
                  ))}
                </select>
                <Button size="sm" onClick={() => vizMutation.mutate(undefined)} loading={vizMutation.isPending}>
                  Render Chart
                </Button>
                {viz && (
                  <Button size="sm" variant="outline" onClick={() => chartRef.current?.exportPng(`eda-${chartType}`)}>
                    <Download className="h-3.5 w-3.5" />
                    PNG
                  </Button>
                )}
              </div>
            </div>

            {viz && (
              <Suspense fallback={<Skeleton className="h-[420px] w-full" />}>
                <PlotlyChart
                  ref={chartRef}
                  data={viz.traces}
                  layout={{ title: `${chartType.toUpperCase()} (${viz.row_count} rows)` }}
                />
              </Suspense>
            )}
          </GlassCard>

          {/* Descriptive Statistics Table */}
          <GlassCard className="p-5 space-y-3">
            <h2 className="font-display text-lg font-semibold">Descriptive Statistics</h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-[#0B1120]">
                  <tr>
                    <th className="px-3 py-2">Column</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Missing %</th>
                    <th className="px-3 py-2">Unique</th>
                    <th className="px-3 py-2">Mean</th>
                    <th className="px-3 py-2">Median</th>
                    <th className="px-3 py-2">Std</th>
                    <th className="px-3 py-2">Min / Max</th>
                    <th className="px-3 py-2">Skewness</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                  {edaReport.descriptive_stats.map((s) => (
                    <tr key={s.column}>
                      <td className="px-3 py-2 font-sans font-semibold">{s.column}</td>
                      <td className="px-3 py-2">{s.dtype}</td>
                      <td className="px-3 py-2">{s.missing_pct}%</td>
                      <td className="px-3 py-2">{s.unique_count}</td>
                      <td className="px-3 py-2">{s.mean ?? '--'}</td>
                      <td className="px-3 py-2">{s.median ?? '--'}</td>
                      <td className="px-3 py-2">{s.std ?? '--'}</td>
                      <td className="px-3 py-2">
                        {s.min !== undefined ? `${s.min} / ${s.max}` : '--'}
                      </td>
                      <td className="px-3 py-2">{s.skewness ?? '--'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>
        </>
      )}
    </div>
  );
}
