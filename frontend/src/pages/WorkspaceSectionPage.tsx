import { GlassCard } from '@/components/ui/GlassCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from 'react-router-dom';

interface WorkspaceSectionPageProps {
  title: string;
  phase: string;
  description: string;
}

export default function WorkspaceSectionPage({
  title,
  phase,
  description,
}: WorkspaceSectionPageProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge variant="violet">{phase}</Badge>
          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">{description}</p>
        </div>
        <Link to="/dashboard">
          <Button variant="outline" size="sm">Back to Overview</Button>
        </Link>
      </div>

      <GlassCard className="p-8 text-center">
        <p className="mx-auto max-w-xl text-sm text-slate-600 dark:text-[#94A3B8]">
          This workspace module is scaffolded in the navigation shell and will be connected to its
          live FastAPI backend engine in {phase}.
        </p>
      </GlassCard>
    </div>
  );
}
