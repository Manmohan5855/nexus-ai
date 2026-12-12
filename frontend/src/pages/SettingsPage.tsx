import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GlassCard } from '@/components/ui/GlassCard';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { toast } from '@/components/ui/Toast';
import { authService } from '@/services/authService';
import { projectsService } from '@/services/projectsService';
import { extractApiError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { user, setUser, accessToken } = useAuthStore();
  const { theme, setTheme, reducedMotion, setReducedMotion } = useUIStore();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [ollamaModel, setOllamaModel] = useState('qwen2.5:3b');

  const { data: sessions = [] } = useQuery({
    queryKey: ['sessions'],
    queryFn: authService.listSessions,
    enabled: Boolean(accessToken),
  });

  const profileMutation = useMutation({
    mutationFn: authService.updateProfile,
    onSuccess: (updated) => {
      setUser(updated);
      setCurrentPassword('');
      setNewPassword('');
      toast({ type: 'success', title: 'Profile updated' });
    },
    onError: (err) => toast({ type: 'error', title: 'Update failed', description: extractApiError(err) }),
  });

  const revokeMutation = useMutation({
    mutationFn: authService.revokeSession,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast({ type: 'success', title: 'Session revoked' });
    },
    onError: (err) => toast({ type: 'error', title: 'Revoke failed', description: extractApiError(err) }),
  });

  const settingsMutation = useMutation({
    mutationFn: projectsService.updateSettings,
    onSuccess: () => toast({ type: 'success', title: 'Preferences saved' }),
    onError: (err) => toast({ type: 'error', title: 'Save failed', description: extractApiError(err) }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
          Manage your profile, password, active refresh sessions, accessibility, and Ollama model defaults.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard className="p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Profile & Password</h2>
          {!accessToken ? (
            <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
              Sign in to manage account profile and security credentials.
            </p>
          ) : (
            <>
              <Input
                label="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              <Input label="Email Address" value={user?.email || ''} disabled />
              <Input
                label="Current Password (for password change)"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              <Input
                label="New Password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <Button
                variant="primary"
                loading={profileMutation.isPending}
                onClick={() =>
                  profileMutation.mutate({
                    full_name: fullName || undefined,
                    current_password: currentPassword || undefined,
                    new_password: newPassword || undefined,
                  })
                }
              >
                Save Account Changes
              </Button>
            </>
          )}
        </GlassCard>

        <GlassCard className="p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Appearance & Local AI</h2>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Theme Mode</p>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Switch between dark obsidian and light mode</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant={theme === 'dark' ? 'primary' : 'outline'} onClick={() => setTheme('dark')}>
                Dark
              </Button>
              <Button size="sm" variant={theme === 'light' ? 'primary' : 'outline'} onClick={() => setTheme('light')}>
                Light
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div>
              <p className="text-sm font-medium">Reduced Motion</p>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Disables 3D WebGL animations and heavy transitions</p>
            </div>
            <input
              type="checkbox"
              checked={reducedMotion}
              onChange={(e) => setReducedMotion(e.target.checked)}
              className="h-4 w-4"
            />
          </div>

          <div className="pt-2">
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-600 dark:text-[#94A3B8] mb-1.5">
              Preferred Local Ollama Model
            </label>
            <select
              value={ollamaModel}
              onChange={(e) => setOllamaModel(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm"
            >
              <option value="qwen2.5:3b">qwen2.5:3b (Lightweight Default)</option>
              <option value="qwen2.5:7b">qwen2.5:7b (Higher Reasoning)</option>
              <option value="llama3.2:3b">llama3.2:3b (Fast Local)</option>
            </select>
          </div>

          {accessToken && (
            <Button
              variant="outline"
              onClick={() =>
                settingsMutation.mutate({
                  theme,
                  reduced_motion: reducedMotion,
                  preferred_ollama_model: ollamaModel,
                })
              }
            >
              Sync Preferences to Profile
            </Button>
          )}
        </GlassCard>
      </div>

      {accessToken && (
        <GlassCard className="p-6">
          <h2 className="font-display text-lg font-semibold mb-4">Active & Recent Sessions</h2>
          <div className="space-y-3">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-medium">{s.user_agent || 'Unknown client'}</p>
                  <p className="text-slate-500 dark:text-[#94A3B8]">
                    IP: {s.ip_address || 'local'} • Created {new Date(s.created_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {s.revoked_at ? (
                    <Badge variant="neutral">Revoked</Badge>
                  ) : (
                    <>
                      <Badge variant="emerald">Active</Badge>
                      <Button size="sm" variant="ghost" onClick={() => revokeMutation.mutate(s.id)}>
                        Revoke
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
