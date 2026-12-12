import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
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

const registerSchema = z
  .object({
    full_name: z.string().min(2, 'Full name must be at least 2 characters'),
    email: z.string().email('Enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirm_password: z.string().min(8, 'Confirm password must be at least 8 characters'),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: 'Passwords do not match',
    path: ['confirm_password'],
  });

type RegisterFormValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const setDemoMode = useUIStore((s) => s.setDemoMode);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterFormValues) => {
    try {
      const data = await authService.register(values);
      setDemoMode(false);
      setAuth(data.user, data.access_token);
      toast({ type: 'success', title: 'Workspace created', description: 'Welcome to NEXUS AI.' });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast({
        type: 'error',
        title: 'Registration failed',
        description: extractApiError(err, 'Unable to register account.'),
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
          <h1 className="mt-5 font-display text-2xl font-bold">Create your workspace</h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-[#94A3B8]">
            Start analyzing datasets locally with open-source AutoML.
          </p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Input
            label="Full Name"
            type="text"
            placeholder="Ada Lovelace"
            error={errors.full_name?.message}
            {...register('full_name')}
          />
          <Input
            label="Email Address"
            type="email"
            placeholder="ada@example.com"
            error={errors.email?.message}
            {...register('email')}
          />
          <Input
            label="Password"
            type="password"
            placeholder="Minimum 8 characters"
            error={errors.password?.message}
            {...register('password')}
          />
          <Input
            label="Confirm Password"
            type="password"
            placeholder="Re-enter password"
            error={errors.confirm_password?.message}
            {...register('confirm_password')}
          />
          <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
            Get Started
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-600 dark:text-[#94A3B8]">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#00D4FF] hover:underline">
            Sign in
          </Link>
        </p>
      </GlassCard>
    </div>
  );
}
