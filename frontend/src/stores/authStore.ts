import { create } from 'zustand';
import type { User } from '@/types/api';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  activeProjectId: string | null;
  setAuth: (user: User, accessToken: string) => void;
  setUser: (user: User) => void;
  setActiveProjectId: (projectId: string | null) => void;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  activeProjectId:
    typeof window !== 'undefined' ? window.localStorage.getItem('nexus_active_project_id') : null,
  setAuth: (user, accessToken) => set({ user, accessToken }),
  setUser: (user) => set({ user }),
  setActiveProjectId: (projectId) => {
    if (typeof window !== 'undefined') {
      if (projectId) window.localStorage.setItem('nexus_active_project_id', projectId);
      else window.localStorage.removeItem('nexus_active_project_id');
    }
    set({ activeProjectId: projectId });
  },
  clearAuth: () => set({ user: null, accessToken: null }),
}));
