import { apiClient } from '@/services/apiClient';

export interface AutonomousRun {
  id: string;
  project_id: string;
  dataset_id: string;
  objective: string;
  status: string;
  stages: Array<{ name: string; status: string }>;
  context: Record<string, unknown>;
  created_at: string;
}

export const workspaceService = {
  async chat(payload: {
    message: string;
    dataset_id?: string;
    project_id?: string;
    conversation_id?: string;
    model?: string;
  }) {
    const { data } = await apiClient.post<{
      conversation_id: string;
      answer: string;
      source: string;
      dataset_id?: string;
    }>('/assistant/chat', payload);
    return data;
  },

  async createAutonomousRun(payload: { project_id: string; dataset_id: string }) {
    const { data } = await apiClient.post<AutonomousRun>('/autonomous/runs', payload);
    return data;
  },

  async getAutonomousRun(runId: string) {
    const { data } = await apiClient.get<AutonomousRun>(`/autonomous/runs/${runId}`);
    return data;
  },

  async approveAutonomousRun(runId: string) {
    const { data } = await apiClient.post<AutonomousRun>(`/autonomous/runs/${runId}/approve`);
    return data;
  },

  async rerunAutonomousStage(runId: string, stageName: string) {
    const { data } = await apiClient.post<AutonomousRun>(
      `/autonomous/runs/${runId}/rerun`,
      null,
      { params: { stage_name: stageName } }
    );
    return data;
  },

  async createReport(payload: {
    project_id: string;
    dataset_id?: string;
    model_id?: string;
    title: string;
    report_format: 'pdf' | 'csv' | 'json' | 'xlsx';
  }) {
    const { data } = await apiClient.post<{
      id: string;
      title: string;
      report_format: string;
      created_at: string;
      download_url: string;
    }>('/reports', payload);
    return data;
  },

  async listReports(projectId?: string) {
    const { data } = await apiClient.get<Array<{
      id: string;
      title: string;
      report_format: string;
      dataset_id: string | null;
      model_id: string | null;
      created_at: string;
    }>>('/reports', { params: projectId ? { project_id: projectId } : undefined });
    return data;
  },

  async downloadReport(reportId: string, title: string) {
    const res = await apiClient.get(`/reports/${reportId}/download`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.bin`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
