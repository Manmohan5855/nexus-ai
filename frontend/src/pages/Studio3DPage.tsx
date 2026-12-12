import { lazy, Suspense, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Box, Download, Maximize2, Minimize2, Play, RotateCcw } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { toast } from '@/components/ui/Toast';
import { datasetsService } from '@/services/datasetsService';
import { analyticsService, type VisualizationResponse } from '@/services/analyticsService';
import { extractApiError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';
import type { PlotlyChartHandle } from '@/components/charts/PlotlyChart';

const PlotlyChart = lazy(() =>
  import('@/components/charts/PlotlyChart').then((m) => ({ default: m.PlotlyChart }))
);

const FeatureNetworkCanvas = lazy(() =>
  import('@/components/three/FeatureNetworkCanvas').then((m) => ({
    default: m.FeatureNetworkCanvas,
  }))
);

const STUDIO_3D_MODES = [
  { value: 'scatter3d', label: '1. 3D Scatter Plot' },
  { value: 'surface3d', label: '2. 3D Surface Plot (Interpolated)' },
  { value: 'bar3d', label: '3. 3D Bar Chart (Aggregated)' },
  { value: 'line3d', label: '4. 3D Line Plot' },
  { value: 'pointcloud3d', label: '5. 3D Point Cloud' },
  { value: 'pca3d', label: '6. 3D PCA Visualization' },
  { value: 'cluster3d', label: '7. 3D Clustering (K-Means)' },
  { value: 'model_comparison3d', label: '8. 3D Model Performance Comparison' },
  { value: 'feature_network', label: '9. Feature Relationship Network (R3F)' },
  { value: 'dim_reduction3d', label: '10. 3D Dimensionality Reduction' },
];

export default function Studio3DPage() {
  const { accessToken, activeProjectId } = useAuthStore();
  const chartRef = useRef<PlotlyChartHandle>(null);
  const studioRef = useRef<HTMLDivElement>(null);

  const [selectedDsId, setSelectedDsId] = useState('');
  const [chartType, setChartType] = useState('scatter3d');
  const [xCol, setXCol] = useState('');
  const [yCol, setYCol] = useState('');
  const [zCol, setZCol] = useState('');
  const [colorCol, setColorCol] = useState('');
  const [sizeCol, setSizeCol] = useState('');
  const [palette, setPalette] = useState('Turbo');
  const [opacity, setOpacity] = useState(0.88);
  const [title, setTitle] = useState('NEXUS 3D Feature Space');
  const [interpolation, setInterpolation] = useState('linear');
  const [nClusters, setNClusters] = useState(3);
  const [reductionMethod, setReductionMethod] = useState('pca');
  const [filterCol, setFilterCol] = useState('');
  const [filterVal, setFilterVal] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [viz, setViz] = useState<VisualizationResponse | null>(null);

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

  const columns = profileData?.profile.columns.map((c) => c.name) || [];

  const vizMutation = useMutation({
    mutationFn: () =>
      analyticsService.generateVisualization({
        dataset_id: dsId,
        chart_type: chartType,
        x: xCol || undefined,
        y: yCol || undefined,
        z: zCol || undefined,
        color: colorCol || undefined,
        size: sizeCol || undefined,
        filters: filterCol && filterVal ? { [filterCol]: filterVal } : undefined,
        interpolation,
        n_clusters: nClusters,
        reduction_method: reductionMethod,
      }),
    onSuccess: (res) => setViz(res),
    onError: (err) => toast({ type: 'error', title: '3D Plot failed', description: extractApiError(err) }),
  });

  const styledTraces = (viz?.traces || []).map((t) => {
    const marker = (t.marker as Record<string, unknown> | undefined) || {};
    return {
      ...t,
      opacity,
      colorscale: t.type === 'surface' ? palette : undefined,
      marker: { ...marker, colorscale: palette, opacity },
    };
  });

  const exportChartDataCsv = () => {
    if (!viz || !viz.traces.length) return;
    const t0 = viz.traces[0] as { x?: unknown[]; y?: unknown[]; z?: unknown[] };
    if (!Array.isArray(t0.x)) return;
    const rows = ['x,y,z'];
    for (let i = 0; i < t0.x.length; i++) {
      rows.push(`${t0.x[i] ?? ''},${t0.y?.[i] ?? ''},${t0.z?.[i] ?? ''}`);
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${chartType}-data.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!accessToken) {
    return (
      <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
        Sign in and upload a dataset to open the Interactive 3D Visualization Studio.
      </GlassCard>
    );
  }

  return (
    <div ref={studioRef} className={`space-y-6 ${fullscreen ? 'fixed inset-0 z-50 overflow-auto bg-[#050816] p-6' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge variant="cyan">10 Interactive 3D Modes</Badge>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
            3D Visualization Studio
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={dsId}
            onChange={(e) => setSelectedDsId(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <Button size="sm" variant="outline" onClick={() => setFullscreen((f) => !f)}>
            {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard className="p-5 lg:col-span-4 space-y-3">
          <h2 className="font-display text-base font-semibold flex items-center gap-2">
            <Box className="h-4 w-4 text-[#00D4FF]" />
            Scene Configuration
          </h2>

          <select
            value={chartType}
            onChange={(e) => setChartType(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-xs"
          >
            {STUDIO_3D_MODES.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>

          <div className="grid grid-cols-3 gap-2">
            <select value={xCol} onChange={(e) => setXCol(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B1120] px-2 py-1.5 text-xs">
              <option value="">X (Auto)</option>
              {columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={yCol} onChange={(e) => setYCol(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B1120] px-2 py-1.5 text-xs">
              <option value="">Y (Auto)</option>
              {columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={zCol} onChange={(e) => setZCol(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B1120] px-2 py-1.5 text-xs">
              <option value="">Z (Auto)</option>
              {columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select value={colorCol} onChange={(e) => setColorCol(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B1120] px-2 py-1.5 text-xs">
              <option value="">Color: Auto</option>
              {columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={sizeCol} onChange={(e) => setSizeCol(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B1120] px-2 py-1.5 text-xs">
              <option value="">Size: Fixed</option>
              {columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select value={palette} onChange={(e) => setPalette(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B1120] px-2 py-1.5 text-xs">
              <option value="Turbo">Palette: Turbo</option>
              <option value="Viridis">Palette: Viridis</option>
              <option value="Portland">Palette: Portland</option>
              <option value="Electric">Palette: Electric</option>
            </select>
            <div className="flex items-center gap-2 text-xs">
              <span>Opacity</span>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
                className="w-full"
              />
            </div>
          </div>

          {chartType === 'surface3d' && (
            <select value={interpolation} onChange={(e) => setInterpolation(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#0B1120] px-2 py-1.5 text-xs">
              <option value="linear">Surface Interpolation: Linear</option>
              <option value="cubic">Surface Interpolation: Cubic</option>
              <option value="nearest">Surface Interpolation: Nearest</option>
            </select>
          )}

          {chartType === 'cluster3d' && (
            <div className="flex items-center justify-between text-xs">
              <span>K-Means Clusters (k={nClusters})</span>
              <input type="range" min={2} max={8} value={nClusters} onChange={(e) => setNClusters(Number(e.target.value))} />
            </div>
          )}

          {chartType === 'dim_reduction3d' && (
            <select value={reductionMethod} onChange={(e) => setReductionMethod(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#0B1120] px-2 py-1.5 text-xs">
              <option value="pca">PCA (3 Components)</option>
              <option value="tsne">t-SNE (3D)</option>
              <option value="mds">MDS (3D)</option>
            </select>
          )}

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Chart Title"
            className="w-full rounded-lg border border-slate-700 bg-[#0B1120] px-2.5 py-1.5 text-xs"
          />

          <div className="grid grid-cols-2 gap-2">
            <select value={filterCol} onChange={(e) => setFilterCol(e.target.value)} className="rounded-lg border border-slate-700 bg-[#0B1120] px-2 py-1.5 text-xs">
              <option value="">Filter column...</option>
              {columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input
              type="text"
              placeholder="Filter value"
              value={filterVal}
              onChange={(e) => setFilterVal(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#0B1120] px-2 py-1.5 text-xs"
            />
          </div>

          <Button
            variant="primary"
            className="w-full"
            disabled={!dsId}
            loading={vizMutation.isPending}
            onClick={() => vizMutation.mutate()}
          >
            <Play className="h-4 w-4" />
            Render 3D Visualization
          </Button>
        </GlassCard>

        <GlassCard className="p-5 lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold">{title}</h2>
            {viz && (
              <div className="flex flex-wrap gap-2">
                {viz.chart_type !== 'feature_network' && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => chartRef.current?.resetCamera()}>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset Camera
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => chartRef.current?.exportPng(`nexus-3d-${chartType}`)}>
                      <Download className="h-3.5 w-3.5" />
                      PNG
                    </Button>
                    <Button size="sm" variant="outline" onClick={exportChartDataCsv}>
                      CSV Data
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          {viz?.notes?.length ? (
            <div className="flex flex-wrap gap-2">
              {viz.notes.map((n, i) => (
                <Badge key={i} variant="neutral">{n}</Badge>
              ))}
            </div>
          ) : null}

          {!viz ? (
            <div className="flex h-[460px] items-center justify-center rounded-xl border border-dashed border-slate-700 text-xs text-slate-500">
              Select a 3D mode on the left and click "Render 3D Visualization".
            </div>
          ) : viz.chart_type === 'feature_network' && viz.network ? (
            <Suspense fallback={<Skeleton className="h-[460px] w-full" />}>
              <FeatureNetworkCanvas network={viz.network} />
            </Suspense>
          ) : (
            <Suspense fallback={<Skeleton className="h-[460px] w-full" />}>
              <PlotlyChart
                ref={chartRef}
                height={500}
                data={styledTraces}
                layout={{
                  title,
                  scene: {
                    xaxis: { title: viz.axes.x },
                    yaxis: { title: viz.axes.y },
                    zaxis: { title: viz.axes.z },
                  },
                }}
              />
            </Suspense>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
