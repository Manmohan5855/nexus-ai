import { apiClient } from '@/services/apiClient';
import type {
  ActivityLog,
  DashboardSummary,
  Project,
  UserSettings,
} from '@/types/api';

export const projectsService = {
  async list(params?: { q?: string; include_archived?: boolean }): Promise<Project[]> {
    const { data } = await apiClient.get<Project[]>('/projects', { params });
    return data;
  },

  async create(payload: { name: string; description?: string }): Promise<Project> {
    const { data } = await apiClient.post<Project>('/projects', payload);
    return data;
  },

  async update(
    id: string,
    payload: { name?: string; description?: string; is_archived?: boolean }
  ): Promise<Project> {
    const { data } = await apiClient.patch<Project>(`/projects/${id}`, payload);
    return data;
  },

  async duplicate(id: string): Promise<Project> {
    const { data } = await apiClient.post<Project>(`/projects/${id}/duplicate`);
    return data;
  },

  async remove(id: string): Promise<void> {
    await apiClient.delete(`/projects/${id}`);
  },

  async getDashboardSummary(): Promise<DashboardSummary> {
    const { data } = await apiClient.get<DashboardSummary>('/dashboard/summary');
    return data;
  },

  async listActivity(limit = 50): Promise<ActivityLog[]> {
    const { data } = await apiClient.get<ActivityLog[]>('/activity', { params: { limit } });
    return data;
  },

  async getSettings(): Promise<UserSettings> {
    const { data } = await apiClient.get<UserSettings>('/settings');
    return data;
  },

  async updateSettings(payload: Partial<UserSettings>): Promise<UserSettings> {
    const { data } = await apiClient.patch<UserSettings>('/settings', payload);
    return data;
  },
};
