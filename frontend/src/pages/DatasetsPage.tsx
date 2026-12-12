import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpDown,
  Database,
  Download,
  FileSpreadsheet,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { toast } from '@/components/ui/Toast';
import { datasetsService } from '@/services/datasetsService';
import { projectsService } from '@/services/projectsService';
import { extractApiError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

export default function DatasetsPage() {
  const queryClient = useQueryClient();
  const { accessToken, activeProjectId, setActiveProjectId } = useAuthStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [excelSheets, setExcelSheets] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [dragOver, setDragOver] = useState(false);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [filterCol, setFilterCol] = useState('');
  const [filterVal, setFilterVal] = useState('');

  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectsService.list(),
    enabled: Boolean(accessToken),
  });

  const projectId = activeProjectId || projects[0]?.id || '';

  const { data: datasets = [], isLoading: datasetsLoading } = useQuery({
    queryKey: ['datasets', projectId],
    queryFn: () => datasetsService.list(projectId || undefined),
    enabled: Boolean(accessToken),
  });

  const { data: samples = [] } = useQuery({
    queryKey: ['sample-datasets'],
    queryFn: datasetsService.listSamples,
  });

  const activeDsId = selectedDatasetId || datasets[0]?.id || null;

  const { data: preview } = useQuery({
    queryKey: ['dataset-preview', activeDsId, page, search, sortBy, sortDir, filterCol, filterVal],
    queryFn: () =>
      datasetsService.preview(activeDsId!, {
        page,
        page_size: 15,
        search: search || undefined,
        sort_by: sortBy || undefined,
        sort_dir: sortDir,
        filter_col: filterCol || undefined,
        filter_val: filterVal || undefined,
      }),
    enabled: Boolean(accessToken && activeDsId),
  });

  const { data: profileData } = useQuery({
    queryKey: ['dataset-profile', activeDsId],
    queryFn: () => datasetsService.profile(activeDsId!),
    enabled: Boolean(accessToken && activeDsId),
  });

  const uploadMutation = useMutation({
    mutationFn: (vars: { file: File; sheetName?: string }) =>
      datasetsService.upload(
        { file: vars.file, projectId, sheetName: vars.sheetName },
        setUploadProgress
      ),
    onSuccess: (created) => {
      setPendingFile(null);
      setExcelSheets([]);
      setUploadProgress(0);
      setSelectedDatasetId(created.id);
      queryClient.invalidateQueries({ queryKey: ['datasets'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      toast({ type: 'success', title: `Uploaded "${created.name}" (${created.row_count} rows)` });
    },
    onError: (err) => {
      setUploadProgress(0);
      toast({ type: 'error', title: 'Upload failed', description: extractApiError(err) });
    },
  });

  const importSampleMutation = useMutation({
    mutationFn: (sampleKey: string) => datasetsService.importSample(sampleKey, projectId),
    onSuccess: (created) => {
      setSelectedDatasetId(created.id);
      queryClient.invalidateQueries({ queryKey: ['datasets'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      toast({ type: 'success', title: `Imported demo dataset "${created.name}"` });
    },
    onError: (err) => toast({ type: 'error', title: 'Import failed', description: extractApiError(err) }),
  });

  const deleteMutation = useMutation({
    mutationFn: datasetsService.remove,
    onSuccess: () => {
      setSelectedDatasetId(null);
      queryClient.invalidateQueries({ queryKey: ['datasets'] });
      toast({ type: 'success', title: 'Dataset deleted' });
    },
    onError: (err) => toast({ type: 'error', title: 'Delete failed', description: extractApiError(err) }),
  });

  const handleChosenFile = async (file: File) => {
    if (!projectId) {
      toast({ type: 'warning', title: 'Create a project first', description: 'Select or create a project before uploading.' });
      return;
    }
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['csv', 'xlsx', 'json', 'tsv'].includes(ext)) {
      toast({ type: 'error', title: 'Invalid file format', description: 'Supported formats: CSV, XLSX, JSON, TSV.' });
      return;
    }
    if (ext === 'xlsx') {
      try {
        const sheets = await datasetsService.inspectExcelSheets(file);
        if (sheets.length > 1) {
          setPendingFile(file);
          setExcelSheets(sheets);
          setSelectedSheet(sheets[0]);
          return;
        }
        uploadMutation.mutate({ file, sheetName: sheets[0] });
        return;
      } catch (err) {
        toast({ type: 'error', title: 'Excel inspection failed', description: extractApiError(err) });
        return;
      }
    }
    uploadMutation.mutate({ file });
  };

  const toggleSort = (col: string) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Dataset Manager
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
            Upload CSV, XLSX, JSON, or TSV files, inspect column types, and import documented demo datasets.
          </p>
        </div>

        {accessToken && projects.length > 0 && (
          <select
            value={projectId}
            onChange={(e) => setActiveProjectId(e.target.value)}
            aria-label="Active Project"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        )}
      </div>

      {/* Upload Dropzone */}
      {accessToken && (
        <GlassCard className="p-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleChosenFile(f);
            }}
            className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
              dragOver
                ? 'border-[#00D4FF] bg-[#00D4FF]/10'
                : 'border-slate-300 dark:border-slate-700'
            }`}
          >
            <Upload className="mx-auto h-8 w-8 text-[#00D4FF]" />
            <p className="mt-3 font-display text-base font-semibold">
              Drag and drop your dataset here
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
              Supports .CSV, .XLSX, .JSON, and .TSV up to configured size limit
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.json,.tsv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleChosenFile(f);
                e.target.value = '';
              }}
            />
            <div className="mt-4">
              <Button
                variant="primary"
                size="sm"
                loading={uploadMutation.isPending}
                onClick={() => fileInputRef.current?.click()}
              >
                Choose File
              </Button>
            </div>
            {uploadProgress > 0 && uploadMutation.isPending && (
              <div className="mx-auto mt-4 max-w-xs">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full bg-[#00D4FF]" style={{ width: `${uploadProgress}%` }} />
                </div>
                <p className="mt-1 text-xs text-[#00D4FF]">{uploadProgress}% uploaded</p>
              </div>
            )}
          </div>

          {pendingFile && excelSheets.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#00D4FF]/40 bg-[#00D4FF]/5 p-4">
              <div className="flex items-center gap-2 text-sm">
                <FileSpreadsheet className="h-4 w-4 text-[#00D4FF]" />
                <span>Select Excel sheet from <strong>{pendingFile.name}</strong>:</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={selectedSheet}
                  onChange={(e) => setSelectedSheet(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-sm"
                >
                  {excelSheets.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <Button
                  size="sm"
                  onClick={() => uploadMutation.mutate({ file: pendingFile, sheetName: selectedSheet })}
                >
                  Import Sheet
                </Button>
              </div>
            </div>
          )}
        </GlassCard>
      )}

      {/* Sample Datasets Catalog */}
      <GlassCard className="p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <Badge variant="amber">Demonstration Datasets</Badge>
            <h2 className="mt-1.5 font-display text-lg font-semibold">
              Built-in Sample & Synthetic Datasets
            </h2>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {samples.map((s) => (
            <div
              key={s.key}
              className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold">{s.name}</h3>
                  <Badge variant="neutral">{s.task_hint.replace(/_/g, ' ')}</Badge>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-[#94A3B8]">{s.description}</p>
                <p className="mt-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  Source: {s.source} ({s.license})
                </p>
              </div>
              {accessToken && projectId && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3 w-full"
                  loading={importSampleMutation.isPending}
                  onClick={() => importSampleMutation.mutate(s.key)}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Import to Project
                </Button>
              )}
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Dataset List + Preview + Profiler */}
      {accessToken && (
        <div className="grid gap-6 lg:grid-cols-12">
          <GlassCard className="p-5 lg:col-span-4 space-y-3">
            <h2 className="font-display text-lg font-semibold">Uploaded Datasets</h2>
            {datasetsLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : datasets.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                No datasets in this project yet. Upload one or import a sample dataset above.
              </p>
            ) : (
              datasets.map((ds) => {
                const selected = ds.id === activeDsId;
                return (
                  <div
                    key={ds.id}
                    onClick={() => {
                      setSelectedDatasetId(ds.id);
                      setPage(1);
                    }}
                    className={`cursor-pointer rounded-xl border p-3.5 transition-colors ${
                      selected
                        ? 'border-[#00D4FF] bg-[#00D4FF]/10'
                        : 'border-slate-200 dark:border-slate-800 hover:border-[#00D4FF]/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-sm">{ds.name}</p>
                        <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                          {ds.row_count} rows × {ds.column_count} cols • v{ds.latest_version}
                        </p>
                      </div>
                      <Badge variant={(ds.quality_score ?? 0) >= 85 ? 'emerald' : 'amber'}>
                        {ds.quality_score?.toFixed(1) ?? '--'}%
                      </Badge>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          datasetsService.downloadCsv(ds.id, ds.name);
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="ml-auto text-rose-500"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteMutation.mutate(ds.id);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </GlassCard>

          <div className="lg:col-span-8 space-y-6">
            {profileData && (
              <GlassCard className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-semibold">Automated Schema Profile</h2>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      Quality Score {profileData.profile.quality_score}% • Missing{' '}
                      {profileData.profile.missing_pct}% • Duplicates {profileData.profile.duplicate_rows}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="cyan">Num: {profileData.profile.column_groups.numerical.length}</Badge>
                    <Badge variant="violet">Cat: {profileData.profile.column_groups.categorical.length}</Badge>
                    <Badge variant="emerald">Target Candidates: {profileData.profile.column_groups.target_candidates.length}</Badge>
                  </div>
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-4 text-xs">
                  {Object.entries(profileData.profile.quality_breakdown).map(([k, v]) => (
                    <div key={k} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                      <p className="capitalize text-slate-500 dark:text-[#94A3B8]">{k}</p>
                      <p className="mt-1 font-display text-base font-bold">{v}%</p>
                    </div>
                  ))}
                </div>
              </GlassCard>
            )}

            {preview && (
              <GlassCard className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-[#00D4FF]" />
                    <h2 className="font-display text-lg font-semibold">
                      Data Preview ({preview.total_rows} rows)
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search rows..."
                        value={search}
                        onChange={(e) => {
                          setSearch(e.target.value);
                          setPage(1);
                        }}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] py-1.5 pl-8 pr-3 text-xs"
                      />
                    </div>
                    <select
                      value={filterCol}
                      onChange={(e) => setFilterCol(e.target.value)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2 py-1.5 text-xs"
                    >
                      <option value="">Filter column...</option>
                      {preview.columns.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    {filterCol && (
                      <input
                        type="text"
                        placeholder="Contains..."
                        value={filterVal}
                        onChange={(e) => {
                          setFilterVal(e.target.value);
                          setPage(1);
                        }}
                        className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2 py-1.5 text-xs"
                      />
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 dark:bg-[#0B1120]">
                      <tr>
                        {preview.columns.map((col) => (
                          <th key={col} className="whitespace-nowrap px-3 py-2.5 font-semibold">
                            <button
                              type="button"
                              onClick={() => toggleSort(col)}
                              className="inline-flex items-center gap-1 hover:text-[#00D4FF]"
                            >
                              <span>{col}</span>
                              <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {preview.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-100/50 dark:hover:bg-white/5">
                          {preview.columns.map((col) => (
                            <td key={col} className="whitespace-nowrap px-3 py-2 font-mono">
                              {row[col] === null || row[col] === undefined ? (
                                <span className="text-amber-500">null</span>
                              ) : (
                                String(row[col])
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
                  <span>
                    Page {preview.page} of {Math.max(1, Math.ceil(preview.total_rows / preview.page_size))}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page * preview.page_size >= preview.total_rows}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </GlassCard>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
