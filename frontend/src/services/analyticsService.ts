import { apiClient } from '@/services/apiClient';

export interface EdaResponse {
  shape: { rows: number; columns: number };
  sampling: { applied: boolean; sample_rows: number; total_rows: number };
  descriptive_stats: Array<{
    column: string;
    dtype: string;
    count: number;
    missing_count: number;
    missing_pct: number;
    unique_count: number;
    mode: unknown;
    mean?: number;
    median?: number;
    std?: number;
    variance?: number;
    min?: number;
    max?: number;
    q1?: number;
    q3?: number;
    skewness?: number;
    kurtosis?: number;
  }>;
  correlation_matrix: { columns: string[]; values: number[][] };
  strong_correlations: Array<{ col_a: string; col_b: string; pearson_r: number }>;
  distributions: Record<string, Array<{ label: string; count: number }>>;
  outlier_summaries: Array<{
    column: string;
    iqr_outlier_count: number;
    iqr_outlier_pct: number;
    lower_fence: number;
    upper_fence: number;
  }>;
  recommended_charts: Array<{
    chart_type: string;
    x?: string;
    y?: string;
    color?: string;
    reason: string;
  }>;
  insights: string[];
}

export interface VisualizationResponse {
  chart_type: string;
  traces: Array<Record<string, unknown>>;
  axes: { x: string; y: string; z: string };
  notes: string[];
  row_count: number;
  network?: {
    nodes: Array<{ id: string; x: number; y: number; z: number }>;
    edges: Array<{ source: string; target: string; correlation: number }>;
  };
}

export const analyticsService = {
  async runEda(datasetId: string): Promise<EdaResponse> {
    const { data } = await apiClient.post<EdaResponse>('/analytics/eda', { dataset_id: datasetId });
    return data;
  },

  async generateVisualization(payload: {
    dataset_id: string;
    chart_type: string;
    x?: string;
    y?: string;
    z?: string;
    color?: string;
    size?: string;
    filters?: Record<string, unknown>;
    interpolation?: string;
    n_clusters?: number;
    reduction_method?: string;
  }): Promise<VisualizationResponse> {
    const { data } = await apiClient.post<VisualizationResponse>('/analytics/visualization', payload);
    return data;
  },
};
