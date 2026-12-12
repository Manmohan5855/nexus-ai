import { NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bot,
  Box,
  BrainCircuit,
  ChevronLeft,
  ChevronRight,
  Database,
  FileText,
  FolderKanban,
  GitCompare,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Target,
  Wand2,
  Workflow,
  X,
} from 'lucide-react';
import { NexusLogo } from '@/components/ui/NexusLogo';
import { Badge } from '@/components/ui/Badge';
import { authService } from '@/services/authService';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';
import { cn } from '@/utils/cn';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/dashboard/projects', label: 'Projects', icon: FolderKanban },
  { to: '/dashboard/datasets', label: 'Dataset Manager', icon: Database },
  { to: '/dashboard/cleaning', label: 'Data Cleaning', icon: Wand2 },
  { to: '/dashboard/eda', label: 'Exploratory Data Analysis', icon: BarChart3 },
  { to: '/dashboard/studio-3d', label: '3D Visualization Studio', icon: Box },
  { to: '/dashboard/automl', label: 'AutoML Studio', icon: BrainCircuit },
  { to: '/dashboard/comparison', label: 'Model Comparison', icon: GitCompare },
  { to: '/dashboard/predictions', label: 'Prediction Center', icon: Target },
  { to: '/dashboard/assistant', label: 'AI Data Assistant', icon: Bot },
  { to: '/dashboard/explainable-ai', label: 'Explainable AI', icon: Sparkles },
  { to: '/dashboard/reports', label: 'Reports', icon: FileText },
  { to: '/dashboard/activity', label: 'Activity History', icon: Activity },
  { to: '/dashboard/settings', label: 'Settings', icon: Settings },
];

export function DashboardLayout() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    theme,
    toggleTheme,
    sidebarCollapsed,
    toggleSidebar,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    demoMode,
    setDemoMode,
  } = useUIStore();

  const { user, clearAuth } = useAuthStore();
  const isDemo = demoMode || searchParams.get('demo') === '1';

  const handleLogout = async () => {
    try {
      if (!isDemo) await authService.logout();
    } catch {
      // Ignore logout errors during client cleanup
    }
    clearAuth();
    setDemoMode(false);
    navigate('/');
  };

  const renderNavLinks = (mobile = false) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3" aria-label="Dashboard Navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => mobile && setMobileSidebarOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-gradient-to-r from-[#00D4FF]/15 to-[#8B5CF6]/15 text-[#0284C7] dark:text-[#00D4FF] border border-[#00D4FF]/30'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:bg-slate-200/70 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-[#F8FAFC]'
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {(!sidebarCollapsed || mobile) && <span className="truncate">{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#050816] dark:text-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden md:flex flex-col border-r border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#0B1120]/95 backdrop-blur-xl transition-all duration-200',
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-slate-800/80 px-3.5">
          <NavLink to="/" aria-label="Back to NEXUS AI home">
            <NexusLogo showText={!sidebarCollapsed} compact />
          </NavLink>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavLinks(false)}

        <div className="border-t border-slate-200 dark:border-slate-800/80 p-2.5">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col bg-white dark:bg-[#0B1120] border-r border-slate-800">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4">
              <NexusLogo compact />
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="Close sidebar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(true)}
            <div className="border-t border-slate-200 dark:border-slate-800 p-3">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-500 hover:bg-rose-500/10"
              >
                <LogOut className="h-4 w-4" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-[#050816]/80 px-4 sm:px-6 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Workspace</span>
              {isDemo && <Badge variant="amber">Demo Preview Mode</Badge>}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <span className="hidden lg:inline-block text-xs text-slate-500 dark:text-[#94A3B8]">
                {user.full_name}
              </span>
            )}
            <NavLink
              to="/dashboard/autonomous"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/10 px-3 py-1.5 text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:bg-[#8B5CF6]/20"
            >
              <Workflow className="h-3.5 w-3.5" />
              Autonomous Analysis
            </NavLink>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-xl border border-slate-200 dark:border-slate-800 p-2 text-slate-600 dark:text-[#94A3B8] hover:text-[#00D4FF]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
