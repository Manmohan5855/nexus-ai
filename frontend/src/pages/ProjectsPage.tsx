import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CheckCircle2,
  Copy,
  Edit3,
  FolderPlus,
  Search,
  Trash2,
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { toast } from '@/components/ui/Toast';
import { projectsService } from '@/services/projectsService';
import { extractApiError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';
import type { Project } from '@/types/api';

export default function ProjectsPage() {
  const queryClient = useQueryClient();
  const { activeProjectId, setActiveProjectId, accessToken } = useAuthStore();
  const [search, setSearch] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects', search, includeArchived],
    queryFn: () => projectsService.list({ q: search || undefined, include_archived: includeArchived }),
    enabled: Boolean(accessToken),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['projects'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const createMutation = useMutation({
    mutationFn: projectsService.create,
    onSuccess: (created) => {
      setNewName('');
      setNewDescription('');
      setActiveProjectId(created.id);
      invalidate();
      toast({ type: 'success', title: `Project "${created.name}" created` });
    },
    onError: (err) => toast({ type: 'error', title: 'Create failed', description: extractApiError(err) }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { name?: string; description?: string; is_archived?: boolean } }) =>
      projectsService.update(id, payload),
    onSuccess: () => {
      setEditingId(null);
      invalidate();
      toast({ type: 'success', title: 'Project updated' });
    },
    onError: (err) => toast({ type: 'error', title: 'Update failed', description: extractApiError(err) }),
  });

  const duplicateMutation = useMutation({
    mutationFn: projectsService.duplicate,
    onSuccess: (copy) => {
      invalidate();
      toast({ type: 'success', title: `Duplicated as "${copy.name}"` });
    },
    onError: (err) => toast({ type: 'error', title: 'Duplicate failed', description: extractApiError(err) }),
  });

  const deleteMutation = useMutation({
    mutationFn: projectsService.remove,
    onSuccess: (_, id) => {
      if (activeProjectId === id) setActiveProjectId(null);
      setConfirmDeleteId(null);
      invalidate();
      toast({ type: 'success', title: 'Project deleted' });
    },
    onError: (err) => toast({ type: 'error', title: 'Delete failed', description: extractApiError(err) }),
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    createMutation.mutate({ name: newName.trim(), description: newDescription.trim() || undefined });
  };

  const startEdit = (p: Project) => {
    setEditingId(p.id);
    setEditName(p.name);
    setEditDesc(p.description || '');
  };

  if (!accessToken) {
    return (
      <GlassCard className="p-8 text-center">
        <h1 className="font-display text-2xl font-bold">Projects</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-[#94A3B8]">
          Sign in or register an account to create persistent, isolated data science projects.
        </p>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Projects</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
            Organize datasets, cleaning versions, AutoML models, and reports by project.
          </p>
        </div>
      </div>

      {/* Create Project Form */}
      <GlassCard className="p-5">
        <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-12 items-end">
          <div className="md:col-span-4">
            <Input
              label="Project Name"
              placeholder="Customer Churn Q4"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
            />
          </div>
          <div className="md:col-span-6">
            <Input
              label="Description"
              placeholder="Optional objective, dataset notes, or modeling goal"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
            />
          </div>
          <div className="md:col-span-2">
            <Button type="submit" variant="primary" className="w-full" loading={createMutation.isPending}>
              <FolderPlus className="h-4 w-4" />
              Create
            </Button>
          </div>
        </form>
      </GlassCard>

      {/* Search & Archive Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search projects..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] py-2 pl-9 pr-3 text-sm outline-none focus:border-[#00D4FF]"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#94A3B8] cursor-pointer">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="rounded border-slate-600"
          />
          Show archived projects
        </label>
      </div>

      {/* Project List */}
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : projects.length === 0 ? (
        <GlassCard className="p-8 text-center text-sm text-slate-600 dark:text-[#94A3B8]">
          No projects found. Create your first project above to get started.
        </GlassCard>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => {
            const isActive = activeProjectId === p.id;
            const isEditing = editingId === p.id;
            return (
              <GlassCard
                key={p.id}
                className={`p-5 ${isActive ? 'border-[#00D4FF] ring-1 ring-[#00D4FF]/30' : ''}`}
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <Input label="Name" value={editName} onChange={(e) => setEditName(e.target.value)} />
                    <Input label="Description" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() =>
                          updateMutation.mutate({
                            id: p.id,
                            payload: { name: editName, description: editDesc },
                          })
                        }
                      >
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-lg font-semibold">{p.name}</h3>
                          {isActive && <Badge variant="cyan">Active</Badge>}
                          {p.is_archived && <Badge variant="amber">Archived</Badge>}
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-[#94A3B8]">
                          {p.description || 'No description provided.'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-[#94A3B8]">
                      <span>{p.dataset_count} Datasets</span>
                      <span>•</span>
                      <span>{p.model_count} Models</span>
                      <span>•</span>
                      <span>{p.report_count} Reports</span>
                    </div>

                    <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant={isActive ? 'secondary' : 'primary'}
                        onClick={() => setActiveProjectId(p.id)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isActive ? 'Selected' : 'Select'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => startEdit(p)} aria-label="Rename project">
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => duplicateMutation.mutate(p.id)}
                        aria-label="Duplicate project"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          updateMutation.mutate({ id: p.id, payload: { is_archived: !p.is_archived } })
                        }
                        aria-label="Archive project"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </Button>
                      {confirmDeleteId === p.id ? (
                        <div className="ml-auto flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => deleteMutation.mutate(p.id)}
                          >
                            Confirm Delete
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-auto text-rose-500 hover:text-rose-400"
                          onClick={() => setConfirmDeleteId(p.id)}
                          aria-label="Delete project"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </GlassCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
