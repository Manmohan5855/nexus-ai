import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { NexusLogo } from '@/components/ui/NexusLogo';
import { GlassCard } from '@/components/ui/GlassCard';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/Toast';
import { authService } from '@/services/authService';
import { extractApiError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setAuth = useAuthStore((s) => s.setAuth);
  const setDemoMode = useUIStore((s) => s.setDemoMode);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    try {
      const data = await authService.login(values);
      setDemoMode(false);
      setAuth(data.user, data.access_token);
      toast({ type: 'success', title: `Welcome back, ${data.user.full_name}` });
      const from = (location.state as { from?: string } | null)?.from || '/dashboard';
      navigate(from, { replace: true });
    } catch (err) {
      toast({
        type: 'error',
        title: 'Sign in failed',
        description: extractApiError(err, 'Invalid credentials.'),
      });
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#050816] px-4 py-12">
      <GlassCard glowBorder className="w-full max-w-md p-8">
        <div className="mb-6 text-center">
          <Link to="/" className="inline-block">
            <NexusLogo />
          </Link>
          <h1 className="mt-5 font-display text-2xl font-bold">Sign in to NEXUS AI</h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-[#94A3B8]">
            Access your isolated datasets, AutoML pipelines, and reports.
          </p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Input
            label="Email Address"
            type="email"
            placeholder="analyst@example.com"
            error={errors.email?.message}
            {...register('email')}
          />
          <Input
            label="Password"
            type="password"
            placeholder="••••••••••••"
            error={errors.password?.message}
            {...register('password')}
          />
          <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
            Sign In
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-600 dark:text-[#94A3B8]">
          New to NEXUS AI?{' '}
          <Link to="/register" className="font-semibold text-[#00D4FF] hover:underline">
            Create an account
          </Link>
        </p>
      </GlassCard>
    </div>
  );
}
