import { apiClient } from '@/services/apiClient';

export interface DatasetItem {
  id: string;
  project_id: string;
  name: string;
  original_filename: string;
  file_format: string;
  sheet_name: string | null;
  row_count: number;
  column_count: number;
  file_size_bytes: number;
  quality_score: number | null;
  is_demo: boolean;
  latest_version: number;
  created_at: string;
  updated_at: string;
}

export interface SampleDatasetMeta {
  key: string;
  name: string;
  filename: string;
  task_hint: string;
  target_hint: string | null;
  source: string;
  license: string;
  description: string;
}

export interface DatasetPreview {
  dataset_id: string;
  version_number: number;
  columns: string[];
  total_rows: number;
  page: number;
  page_size: number;
  rows: Array<Record<string, unknown>>;
}

export interface DatasetProfileResponse {
  dataset_id: string;
  version_number: number;
  profile: {
    shape: { rows: number; columns: number };
    missing_cells: number;
    missing_pct: number;
    duplicate_rows: number;
    quality_score: number;
    quality_breakdown: {
      completeness: number;
      uniqueness: number;
      validity: number;
      consistency: number;
    };
    column_groups: {
      numerical: string[];
      categorical: string[];
      boolean: string[];
      datetime: string[];
      identifiers: string[];
      constants: string[];
      target_candidates: string[];
    };
    columns: Array<{
      name: string;
      dtype: string;
      semantic_type: string;
      missing_count: number;
      missing_pct: number;
      unique_count: number;
      is_constant: boolean;
      is_identifier: boolean;
      min?: number;
      max?: number;
      mean?: number;
      median?: number;
      std?: number;
    }>;
  };
  recommended_cleaning_plan: Array<{
    operation: string;
    params: Record<string, unknown>;
    reason: string;
  }>;
}

export interface CleaningStep {
  operation: string;
  params: Record<string, unknown>;
}

export interface CleaningComparison {
  before: { rows: number; columns: number; missing_cells: number; duplicate_rows: number; quality_score: number };
  after: { rows: number; columns: number; missing_cells: number; duplicate_rows: number; quality_score: number };
  preview_rows: Array<Record<string, unknown>>;
  preview_columns: string[];
  execution_notes?: Array<Record<string, unknown>>;
}

export const datasetsService = {
  async list(projectId?: string): Promise<DatasetItem[]> {
    const { data } = await apiClient.get<DatasetItem[]>('/datasets', {
      params: projectId ? { project_id: projectId } : undefined,
    });
    return data;
  },

  async listSamples(): Promise<SampleDatasetMeta[]> {
    const { data } = await apiClient.get<{ samples: SampleDatasetMeta[] }>('/datasets/samples');
    return data.samples;
  },

  async importSample(sampleKey: string, projectId: string): Promise<DatasetItem> {
    const { data } = await apiClient.post<DatasetItem>(
      `/datasets/samples/${sampleKey}/import`,
      null,
      { params: { project_id: projectId } }
    );
    return data;
  },

  async inspectExcelSheets(file: File): Promise<string[]> {
    const form = new FormData();
    form.append('file', file);
    const { data } = await apiClient.post<{ sheets: string[] }>('/datasets/inspect-excel', form);
    return data.sheets;
  },

  async upload(
    payload: { file: File; projectId: string; name?: string; sheetName?: string },
    onProgress?: (pct: number) => void
  ): Promise<DatasetItem> {
    const form = new FormData();
    form.append('project_id', payload.projectId);
    if (payload.name) form.append('name', payload.name);
    if (payload.sheetName) form.append('sheet_name', payload.sheetName);
    form.append('file', payload.file);

    const { data } = await apiClient.post<DatasetItem>('/datasets/upload', form, {
      onUploadProgress: (evt) => {
        if (evt.total && onProgress) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    });
    return data;
  },

  async preview(
    datasetId: string,
    params: {
      page?: number;
      page_size?: number;
      search?: string;
      sort_by?: string;
      sort_dir?: 'asc' | 'desc';
      filter_col?: string;
      filter_val?: string;
    }
  ): Promise<DatasetPreview> {
    const { data } = await apiClient.get<DatasetPreview>(`/datasets/${datasetId}/preview`, { params });
    return data;
  },

  async profile(datasetId: string): Promise<DatasetProfileResponse> {
    const { data } = await apiClient.get<DatasetProfileResponse>(`/datasets/${datasetId}/profile`);
    return data;
  },

  async downloadCsv(datasetId: string, filename: string): Promise<void> {
    const res = await apiClient.get(`/datasets/${datasetId}/download`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async remove(datasetId: string): Promise<void> {
    await apiClient.delete(`/datasets/${datasetId}`);
  },

  async previewCleaning(datasetId: string, operations: CleaningStep[]): Promise<CleaningComparison> {
    const { data } = await apiClient.post<CleaningComparison>('/cleaning/preview', {
      dataset_id: datasetId,
      operations,
    });
    return data;
  },

  async applyCleaning(datasetId: string, operations: CleaningStep[], notes?: string) {
    const { data } = await apiClient.post('/cleaning/apply', {
      dataset_id: datasetId,
      operations,
      notes,
    });
    return data;
  },

  async undoCleaning(datasetId: string) {
    const { data } = await apiClient.post('/cleaning/undo', { dataset_id: datasetId });
    return data;
  },

  async cleaningHistory(datasetId: string) {
    const { data } = await apiClient.get(`/cleaning/history/${datasetId}`);
    return data as Array<{
      id: string;
      operation_type: string;
      is_reverted: boolean;
      created_at: string;
      before_summary_json: Record<string, unknown> | null;
      after_summary_json: Record<string, unknown> | null;
    }>;
  },
};
