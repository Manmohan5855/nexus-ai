import { apiClient } from '@/services/apiClient';

export interface TrainedModelItem {
  id: string;
  project_id: string;
  dataset_id: string;
  job_id: string;
  algorithm: string;
  task_type: string;
  target_column: string | null;
  feature_schema: {
    features: Array<{
      name: string;
      kind: 'numerical' | 'categorical';
      categories?: string[] | null;
      default?: unknown;
    }>;
  };
  hyperparams: {
    best_params?: Record<string, unknown>;
    hpo_trials?: Array<{ params: Record<string, unknown>; score: number }>;
  };
  is_recommended: boolean;
  training_duration_sec: number;
  cv_metrics: Record<string, number | null>;
  test_metrics: Record<string, number | null>;
  charts: Record<string, unknown>;
  created_at: string;
}

export interface TrainingJobStatus {
  id: string;
  dataset_id: string;
  project_id: string;
  task_type: string;
  target_column: string | null;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  current_algorithm: string | null;
  progress_pct: number;
  elapsed_seconds: number;
  error_message: string | null;
  completed_models: string[];
  failed_models: Array<{ algorithm: string; error: string }>;
  model_ids: string[];
}

export interface ExplainModelResponse {
  supported: boolean;
  method?: string;
  task_type: string;
  expected_value?: number;
  global_importance?: Array<{ feature: string; importance: number }>;
  local_waterfall?: Array<{ feature: string; shap_value: number; feature_value: number }>;
  shap_summary?: Array<{ feature: string; shap_values: number[]; feature_values: number[] }>;
  permutation_importance?: Array<{ feature: string; importance: number }>;
  partial_dependence?: { feature: string; grid: number[]; average: number[] } | null;
  plain_language_summary?: string;
  message?: string;
  disclaimer: string;
}

export const mlService = {
  async recommendTask(datasetId: string, targetColumn?: string) {
    const { data } = await apiClient.post<{
      recommended_task_type: string;
      available_algorithms: Record<string, string[]>;
      columns: string[];
    }>('/ml/recommend-task', {
      dataset_id: datasetId,
      target_column: targetColumn || null,
    });
    return data;
  },

  async startTraining(payload: {
    dataset_id: string;
    task_type: string;
    target_column?: string | null;
    selected_features?: string[];
    algorithms: string[];
    test_size: number;
    cv_folds: number;
    random_seed: number;
    metric?: string;
    search_budget: 'fast' | 'balanced' | 'advanced';
  }) {
    const { data } = await apiClient.post<{ job_id: string; status: string }>('/ml/train', payload);
    return data;
  },

  async getJob(jobId: string): Promise<TrainingJobStatus> {
    const { data } = await apiClient.get<TrainingJobStatus>(`/ml/jobs/${jobId}`);
    return data;
  },

  async cancelJob(jobId: string) {
    const { data } = await apiClient.post(`/ml/jobs/${jobId}/cancel`);
    return data;
  },

  async listModels(params?: { project_id?: string; task_type?: string }): Promise<TrainedModelItem[]> {
    const { data } = await apiClient.get<TrainedModelItem[]>('/ml/models', { params });
    return data;
  },

  async explainModel(modelId: string, rowIndex = 0): Promise<ExplainModelResponse> {
    const { data } = await apiClient.get<ExplainModelResponse>(`/ml/models/${modelId}/explain`, {
      params: { row_index: rowIndex },
    });
    return data;
  },

  async deleteModel(modelId: string) {
    await apiClient.delete(`/ml/models/${modelId}`);
  },

  async downloadModel(modelId: string, algorithm: string) {
    const res = await apiClient.get(`/ml/models/${modelId}/download`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${algorithm}_${modelId.slice(0, 8)}.joblib`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async predictSingle(modelId: string, features: Record<string, unknown>) {
    const { data } = await apiClient.post('/ml/predict', { model_id: modelId, features });
    return data;
  },

  async predictBatch(modelId: string, file: File) {
    const form = new FormData();
    form.append('model_id', modelId);
    form.append('file', file);
    const { data } = await apiClient.post('/ml/predict/batch', form);
    return data as {
      prediction_id: string;
      row_count: number;
      columns: string[];
      preview: Array<Record<string, unknown>>;
    };
  },

  async listPredictions() {
    const { data } = await apiClient.get('/ml/predictions');
    return data as Array<{
      id: string;
      model_id: string;
      mode: string;
      row_count: number;
      output_json: Record<string, unknown>;
      has_csv: boolean;
      created_at: string;
    }>;
  },

  async downloadBatchPrediction(predictionId: string) {
    const res = await apiClient.get(`/ml/predictions/${predictionId}/download`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `predictions_${predictionId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },
};
