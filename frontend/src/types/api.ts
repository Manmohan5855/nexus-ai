export interface User {
  id: string;
  full_name: string;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface SessionInfo {
  id: string;
  jti: string;
  user_agent: string | null;
  ip_address: string | null;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

export interface Project {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  is_archived: boolean;
  config_json: Record<string, unknown> | null;
  dataset_count: number;
  model_count: number;
  report_count: number;
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: string;
  project_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details_json: Record<string, unknown> | null;
  created_at: string;
}

export interface UserSettings {
  theme: 'dark' | 'light';
  reduced_motion: boolean;
  preferred_ollama_model: string;
  preferences_json: Record<string, unknown> | null;
}

export interface DashboardSummary {
  total_datasets: number;
  records_analyzed: number;
  trained_models: number;
  generated_reports: number;
  recent_projects: Array<{
    id: string;
    name: string;
    description: string | null;
    updated_at: string;
  }>;
  dataset_quality_scores: Array<{
    id: string;
    name: string;
    quality_score: number | null;
    row_count: number;
  }>;
  running_jobs: Array<{
    id: string;
    task_type: string;
    status: string;
    current_algorithm: string | null;
    progress_pct: number;
  }>;
  recent_activities: Array<{
    id: string;
    action: string;
    resource_type: string;
    resource_id: string | null;
    created_at: string;
  }>;
  model_summaries: Array<{
    id: string;
    algorithm: string;
    task_type: string;
    target_column: string | null;
    is_recommended: boolean;
    metrics: Record<string, unknown>;
  }>;
}
