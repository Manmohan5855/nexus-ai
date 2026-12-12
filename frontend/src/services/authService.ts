import { apiClient } from '@/services/apiClient';
import type { AuthTokenResponse, SessionInfo, User } from '@/types/api';

export const authService = {
  async register(payload: {
    full_name: string;
    email: string;
    password: string;
    confirm_password: string;
  }): Promise<AuthTokenResponse> {
    const { data } = await apiClient.post<AuthTokenResponse>('/auth/register', payload);
    return data;
  },

  async login(payload: { email: string; password: string }): Promise<AuthTokenResponse> {
    const { data } = await apiClient.post<AuthTokenResponse>('/auth/login', payload);
    return data;
  },

  async logout(): Promise<void> {
    await apiClient.post('/auth/logout');
  },

  async me(): Promise<User> {
    const { data } = await apiClient.get<User>('/auth/me');
    return data;
  },

  async updateProfile(payload: {
    full_name?: string;
    current_password?: string;
    new_password?: string;
  }): Promise<User> {
    const { data } = await apiClient.patch<User>('/auth/profile', payload);
    return data;
  },

  async listSessions(): Promise<SessionInfo[]> {
    const { data } = await apiClient.get<SessionInfo[]>('/auth/sessions');
    return data;
  },

  async revokeSession(sessionId: string): Promise<void> {
    await apiClient.delete(`/auth/sessions/${sessionId}`);
  },
};
