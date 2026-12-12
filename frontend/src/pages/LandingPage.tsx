import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import gsap from 'gsap';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bot,
  Box,
  BrainCircuit,
  ChevronDown,
  Cpu,
  FileSpreadsheet,
  GitBranch,
  Layers,
  Menu,
  Moon,
  Play,
  ShieldCheck,
  Sparkles,
  Sun,
  Wand2,
  X,
} from 'lucide-react';
import { NexusLogo } from '@/components/ui/NexusLogo';
import { Button } from '@/components/ui/Button';
import { GlassCard } from '@/components/ui/GlassCard';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { useUIStore } from '@/stores/uiStore';

const NeuralSphereCanvas = lazy(() =>
  import('@/components/three/NeuralSphereCanvas').then((m) => ({
    default: m.NeuralSphereCanvas,
  }))
);

const Analytics3DPreviewCanvas = lazy(() =>
  import('@/components/three/Analytics3DPreviewCanvas').then((m) => ({
    default: m.Analytics3DPreviewCanvas,
  }))
);

const FEATURES = [
  {
    id: 'cleaning',
    icon: Wand2,
    title: 'Data Quality & Cleaning Engine',
    accent: 'text-[#00D4FF]',
    summary:
      'Profile schema types, missingness, duplicates, and outliers with transparent completeness/consistency scoring and reversible transformation versions.',
    capabilities: ['Mean/Median/Mode/KNN-style & row imputation', 'IQR, Z-Score & Isolation Forest outlier checks', 'Versioned undo history'],
  },
  {
    id: 'eda',
    icon: BarChart3,
    title: 'Automated Exploratory Analysis',
    accent: 'text-[#8B5CF6]',
    summary:
      'Compute descriptive statistics, skewness, kurtosis, correlation matrices, and rule-based statistical insights directly from uploaded datasets.',
    capabilities: ['11 interactive 2D chart families', 'Type-aware chart recommendations', 'Transparent large-dataset sampling'],
  },
  {
    id: 'studio3d',
    icon: Box,
    title: '3D Visualization Studio',
    accent: 'text-[#10B981]',
    summary:
      'Explore 3D scatter, surface, PCA, clustering, and feature relationship networks powered by Plotly.js and React Three Fiber.',
    capabilities: ['10 dedicated 3D visualization modes', 'Camera, palette & opacity controls', 'PNG & data export'],
  },
  {
    id: 'automl',
    icon: BrainCircuit,
    title: 'Leakage-Free AutoML Studio',
    accent: 'text-[#00D4FF]',
    summary:
      'Train Scikit-learn, XGBoost, LightGBM, and Statsmodels pipelines with strict train-only preprocessing and held-out test evaluation.',
    capabilities: ['Classification, Regression, Clustering & Forecasting', 'GridSearchCV, RandomizedSearchCV & Optuna', 'Live WebSocket job telemetry'],
  },
  {
    id: 'xai',
    icon: Sparkles,
    title: 'Explainable AI (SHAP)',
    accent: 'text-[#8B5CF6]',
    summary:
      'Inspect global feature importance, local waterfall explanations, permutation importance, and partial dependence with causal caveats.',
    capabilities: ['Bounded-background SHAP computation', 'Plain-language prediction breakdowns', 'Correlation vs. causation clarity'],
  },
  {
    id: 'assistant',
    icon: Bot,
    title: 'Local AI Data Assistant',
    accent: 'text-[#10B981]',
    summary:
      'Connect optionally to local Ollama models (Qwen2.5, Llama 3.2) backed by allowlisted analytical tools and an offline deterministic fallback.',
    capabilities: ['Zero cloud LLM keys required', 'Untrusted-data prompt isolation', 'Streaming responses & project memory'],
  },
];

const WORKFLOW_STAGES = [
  { step: 1, label: 'Dataset Inspection', detail: 'Validate file structure, detect types, and flag candidate identifiers or target columns.' },
  { step: 2, label: 'Quality Assessment', detail: 'Compute completeness, uniqueness, validity, and consistency scores.' },
  { step: 3, label: 'Cleaning Plan & Approval', detail: 'Propose deterministic imputation/outlier steps and pause for explicit user approval.' },
  { step: 4, label: 'Automated EDA & Charts', detail: 'Calculate correlations, distributions, and type-matched visual recommendations.' },
  { step: 5, label: 'Target Confirmation & AutoML', detail: 'Confirm target variable, run leakage-free CV pipelines, and compare algorithms.' },
  { step: 6, label: 'Explainability & PDF Report', detail: 'Generate SHAP explanations and export a branded ReportLab analytical report.' },
];

const ML_FAMILIES = [
  {
    category: 'Classification',
    algorithms: ['Logistic Regression', 'Decision Tree', 'Random Forest', 'SVM', 'K-Nearest Neighbors', 'Naive Bayes', 'Gradient Boosting', 'XGBoost', 'LightGBM'],
    metrics: 'Accuracy, Precision, Recall, F1, ROC-AUC, Confusion Matrix',
  },
  {
    category: 'Regression',
    algorithms: ['Linear Regression', 'Ridge', 'Lasso', 'Decision Tree', 'Random Forest', 'Gradient Boosting', 'XGBoost', 'LightGBM'],
    metrics: 'MAE, MSE, RMSE, R², Residual & Actual vs. Predicted Plots',
  },
  {
    category: 'Clustering',
    algorithms: ['K-Means', 'DBSCAN', 'Agglomerative Clustering'],
    metrics: 'Silhouette Score, Davies-Bouldin Index, Cluster Distribution',
  },
  {
    category: 'Time-Series Forecasting',
    algorithms: ['ARIMA', 'Exponential Smoothing', 'Lag-Based ML Regression'],
    metrics: 'Chronological Split, TimeSeriesSplit CV, MAE, RMSE, MAPE',
  },
];

const DEMO_SHAP_FEATURES = [
  { feature: 'petal_length_cm', impact: 0.42, direction: 'positive' },
  { feature: 'petal_width_cm', impact: 0.34, direction: 'positive' },
  { feature: 'sepal_length_cm', impact: -0.11, direction: 'negative' },
  { feature: 'sepal_width_cm', impact: 0.06, direction: 'positive' },
];

const FORMATS = [
  { ext: 'CSV', desc: 'Comma-separated tabular files with automatic delimiter & encoding handling.' },
  { ext: 'XLSX', desc: 'Multi-sheet Excel workbooks with interactive sheet selection & decompression guards.' },
  { ext: 'JSON', desc: 'Record-oriented or nested JSON arrays normalized safely into structured columns.' },
  { ext: 'TSV', desc: 'Tab-separated scientific datasets with automatic schema profiling.' },
];

const TECH_STACK = [
  'React 18 + TypeScript',
  'Three.js + React Three Fiber',
  'Plotly.js + Recharts + D3.js',
  'FastAPI + Uvicorn + WebSockets',
  'Pandas + NumPy + SciPy',
  'Scikit-learn + XGBoost + LightGBM',
  'SHAP + Statsmodels + Optuna',
  'Ollama (Qwen2.5 / Llama 3.2)',
  'SQLAlchemy + Alembic + SQLite/PostgreSQL',
  'ReportLab + Docker + Pytest + Playwright',
];

const FAQS = [
  {
    q: 'Does NEXUS AI require paid API keys like OpenAI, Gemini, or Anthropic?',
    a: 'No. Every analytics, data cleaning, AutoML, SHAP explainability, prediction, and PDF reporting workflow runs locally using open-source Python libraries. Local LLM chat uses optional Ollama models.',
  },
  {
    q: 'What happens if Ollama is not installed on my computer?',
    a: 'All core data science and machine learning features work completely without Ollama. In the AI Data Assistant, NEXUS AI automatically switches to a deterministic rule-based analytical assistant backed by computed dataset statistics.',
  },
  {
    q: 'How does NEXUS AI prevent data leakage during model training?',
    a: 'All imputers, scalers, and encoders are encapsulated inside Scikit-learn ColumnTransformer and Pipeline objects fitted strictly on training folds. Held-out test sets are never used for preprocessing or model selection.',
  },
  {
    q: 'Can other users see my uploaded datasets or trained models?',
    a: 'No. Every project, dataset, cleaning version, model artifact, conversation, and report enforces user ownership checks on the backend and stores files in isolated user-scoped directories.',
  },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const { theme, toggleTheme, reducedMotion, setDemoMode } = useUIStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeFeature, setActiveFeature] = useState(FEATURES[0].id);
  const [activeStage, setActiveStage] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const heroRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reducedMotion || !heroRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from('.hero-stagger', {
        y: 20,
        opacity: 0,
        duration: 0.65,
        stagger: 0.1,
        ease: 'power2.out',
      });
    }, heroRef);
    return () => ctx.revert();
  }, [reducedMotion]);

  const handleExploreDemo = () => {
    setDemoMode(true);
    navigate('/dashboard?demo=1');
  };

  const selectedFeature = FEATURES.find((f) => f.id === activeFeature) ?? FEATURES[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#050816] dark:text-[#F8FAFC] transition-colors">
      {/* Subtle Ambient Background */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 left-1/4 h-96 w-96 rounded-full bg-[#00D4FF]/10 blur-[120px]" />
        <div className="absolute top-1/3 right-1/5 h-96 w-96 rounded-full bg-[#8B5CF6]/10 blur-[130px]" />
      </div>

      {/* Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/70 bg-white/80 dark:bg-[#050816]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <a href="#home" aria-label="NEXUS AI Home">
            <NexusLogo />
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 dark:text-[#94A3B8] md:flex">
            <a href="#home" className="hover:text-[#00D4FF] transition-colors">Home</a>
            <a href="#features" className="hover:text-[#00D4FF] transition-colors">Features</a>
            <a href="#how-it-works" className="hover:text-[#00D4FF] transition-colors">How It Works</a>
            <a href="#playground" className="hover:text-[#00D4FF] transition-colors">AI Playground</a>
            <a href="#about" className="hover:text-[#00D4FF] transition-colors">About</a>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-xl border border-slate-200 dark:border-slate-800 p-2 text-slate-600 dark:text-[#94A3B8] hover:border-[#00D4FF]/50 hover:text-[#00D4FF]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link to="/login">
              <Button variant="ghost" size="sm">Login</Button>
            </Link>
            <Link to="/register">
              <Button variant="primary" size="sm" magnetic>
                Get Started
              </Button>
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((o) => !o)}
            aria-label="Toggle navigation menu"
            className="rounded-xl border border-slate-200 dark:border-slate-800 p-2 md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] px-4 py-4 space-y-3 md:hidden">
            <div className="flex flex-col gap-2 text-sm">
              <a href="#home" onClick={() => setMobileMenuOpen(false)} className="py-1.5">Home</a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)} className="py-1.5">Features</a>
              <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="py-1.5">How It Works</a>
              <a href="#playground" onClick={() => setMobileMenuOpen(false)} className="py-1.5">AI Playground</a>
              <a href="#about" onClick={() => setMobileMenuOpen(false)} className="py-1.5">About</a>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <Link to="/login" className="flex-1">
                <Button variant="outline" size="sm" className="w-full">Login</Button>
              </Link>
              <Link to="/register" className="flex-1">
                <Button variant="primary" size="sm" className="w-full">Get Started</Button>
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section id="home" ref={heroRef} className="relative mx-auto max-w-7xl px-4 pt-12 pb-20 sm:px-6 lg:px-8 lg:pt-20">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <div className="hero-stagger">
              <Badge variant="cyan">
                <Cpu className="h-3.5 w-3.5" />
                Open-Source Local-First AI Data Science
              </Badge>
            </div>
            <h1 className="hero-stagger font-display text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl leading-[1.08]">
              Your Data. Your Intelligence.{' '}
              <span className="bg-gradient-to-r from-[#00D4FF] via-[#60A5FA] to-[#8B5CF6] bg-clip-text text-transparent">
                Your Future.
              </span>
            </h1>
            <p className="hero-stagger max-w-xl text-base sm:text-lg text-slate-600 dark:text-[#94A3B8] leading-relaxed">
              Transform raw datasets into intelligent insights, powerful predictions and interactive
              visualizations using an autonomous AI-powered data science platform.
            </p>
            <div className="hero-stagger flex flex-wrap items-center gap-4 pt-2">
              <Link to="/register">
                <Button variant="primary" size="lg" magnetic>
                  Start Analyzing
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Button variant="outline" size="lg" onClick={handleExploreDemo}>
                <Play className="h-4 w-4 text-[#00D4FF]" />
                Explore Demo
              </Button>
            </div>
            <div className="hero-stagger grid grid-cols-3 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800/80">
              <div>
                <p className="text-xs uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">Inference</p>
                <p className="mt-1 font-display text-sm font-semibold text-[#10B981]">100% Local Ready</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">ML Tasks</p>
                <p className="mt-1 font-display text-sm font-semibold">4 Core Paradigms</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">API Keys</p>
                <p className="mt-1 font-display text-sm font-semibold text-[#00D4FF]">Zero Required</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <GlassCard glowBorder className="relative h-[380px] sm:h-[440px] overflow-hidden p-2">
              <div className="absolute left-4 top-4 z-10 flex items-center gap-2 rounded-full border border-[#00D4FF]/30 bg-[#050816]/80 px-3 py-1 text-[11px] font-medium text-[#00D4FF] backdrop-blur-md">
                <span className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse" />
                Interactive 3D Neural Core
              </div>
              <Suspense fallback={<Skeleton className="h-full w-full" />}>
                <NeuralSphereCanvas className="h-full w-full" />
              </Suspense>
            </GlassCard>
          </div>
        </div>
      </section>

      {/* Interactive Feature Cards */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <Badge variant="violet">Platform Capabilities</Badge>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight">
              End-to-End Autonomous Data Science
            </h2>
          </div>
          <p className="max-w-lg text-sm text-slate-600 dark:text-[#94A3B8]">
            Every module operates on real uploaded files using Scikit-learn, Pandas, SHAP, Plotly,
            and ReportLab — without hardcoded mock dashboards.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              const isActive = feat.id === selectedFeature.id;
              return (
                <button
                  key={feat.id}
                  type="button"
                  onClick={() => setActiveFeature(feat.id)}
                  className="text-left"
                >
                  <GlassCard
                    interactive
                    className={`h-full p-5 ${
                      isActive ? 'border-[#00D4FF] ring-1 ring-[#00D4FF]/40' : ''
                    }`}
                  >
                    <Icon className={`h-6 w-6 ${feat.accent}`} />
                    <h3 className="mt-3 font-display text-base font-semibold">{feat.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                      {feat.summary}
                    </p>
                  </GlassCard>
                </button>
              );
            })}
          </div>

          <GlassCard glowBorder className="flex flex-col justify-between p-6 lg:col-span-5">
            <div>
              <Badge variant="emerald">Active Module Inspector</Badge>
              <h3 className="mt-4 font-display text-2xl font-bold">{selectedFeature.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                {selectedFeature.summary}
              </p>
              <ul className="mt-6 space-y-3">
                {selectedFeature.capabilities.map((cap) => (
                  <li key={cap} className="flex items-start gap-2.5 text-sm">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                    <span>{cap}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-8 pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Included in local & Docker deployments
              </span>
              <Link to="/register">
                <Button size="sm" variant="primary">Launch Workspace</Button>
              </Link>
            </div>
          </GlassCard>
        </div>
      </section>

      {/* Animated Workflow Demonstration */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <Badge variant="cyan">Autonomous Pipeline</Badge>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight">
            Human-in-the-Loop Autonomous Analysis
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600 dark:text-[#94A3B8]">
            Inspect each stage, approve cleaning plans, confirm supervised targets, and re-run stages individually.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-6">
          {WORKFLOW_STAGES.map((stage, idx) => {
            const active = idx === activeStage;
            return (
              <motion.button
                key={stage.step}
                type="button"
                whileHover={reducedMotion ? undefined : { y: -3 }}
                onClick={() => setActiveStage(idx)}
                className={`rounded-2xl border p-4 text-left transition-all ${
                  active
                    ? 'border-[#00D4FF] bg-[#00D4FF]/10 shadow-glow'
                    : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-[#111827]/70'
                }`}
              >
                <span className="text-xs font-mono text-[#00D4FF]">STAGE 0{stage.step}</span>
                <p className="mt-1.5 font-display text-sm font-semibold">{stage.label}</p>
              </motion.button>
            );
          })}
        </div>

        <GlassCard className="mt-5 p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="text-xs font-mono uppercase text-[#8B5CF6]">
                Stage 0{WORKFLOW_STAGES[activeStage].step} Specification
              </span>
              <h3 className="mt-1 font-display text-lg font-semibold">
                {WORKFLOW_STAGES[activeStage].label}
              </h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-[#94A3B8]">
                {WORKFLOW_STAGES[activeStage].detail}
              </p>
            </div>
            <Badge variant="emerald">
              <Activity className="h-3.5 w-3.5" />
              Approval Gate Enforced
            </Badge>
          </div>
        </GlassCard>
      </section>

      {/* 3D Analytics Preview & Explainable AI Playground */}
      <section id="playground" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-2">
          <GlassCard className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <Badge variant="cyan">Demonstration 3D Projection</Badge>
                <h3 className="mt-2 font-display text-2xl font-bold">3D Analytics Preview</h3>
              </div>
              <span className="text-xs text-slate-500 dark:text-[#94A3B8]">Drag to orbit</span>
            </div>
            <p className="mt-2 text-xs text-slate-600 dark:text-[#94A3B8]">
              Simulated 3-cluster demonstration projection illustrating how the 3D Studio renders grouped feature embeddings.
            </p>
            <div className="mt-4 h-72 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-[#050816]">
              <Suspense fallback={<Skeleton className="h-full w-full" />}>
                <Analytics3DPreviewCanvas className="h-full w-full" />
              </Suspense>
            </div>
          </GlassCard>

          <GlassCard className="p-6 flex flex-col justify-between">
            <div>
              <Badge variant="violet">Demonstration SHAP Breakdown</Badge>
              <h3 className="mt-2 font-display text-2xl font-bold">Explainable AI Demonstration</h3>
              <p className="mt-2 text-xs text-slate-600 dark:text-[#94A3B8]">
                Illustrative local SHAP contribution values showing how feature attributions explain a model output without claiming causation.
              </p>

              <div className="mt-6 space-y-4">
                {DEMO_SHAP_FEATURES.map((item) => {
                  const pct = Math.round(Math.abs(item.impact) * 100);
                  const pos = item.direction === 'positive';
                  return (
                    <div key={item.feature} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono">{item.feature}</span>
                        <span className={pos ? 'text-[#10B981]' : 'text-rose-400'}>
                          {pos ? '+' : ''}{item.impact.toFixed(2)} SHAP
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${pos ? 'bg-[#00D4FF]' : 'bg-[#8B5CF6]'}`}
                          style={{ width: `${Math.min(pct * 2, 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
              Note: Feature contributions reflect associative model attribution, not proof of causal relationships.
            </div>
          </GlassCard>
        </div>
      </section>

      {/* ML Capabilities & Supported Formats */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10">
          <Badge variant="emerald">Machine Learning Engine</Badge>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight">
            Supported Algorithms & Evaluation Suites
          </h2>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {ML_FAMILIES.map((fam) => (
            <GlassCard key={fam.category} className="p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold">{fam.category}</h3>
                <Layers className="h-5 w-5 text-[#00D4FF]" />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {fam.algorithms.map((algo) => (
                  <span
                    key={algo}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/70 dark:bg-[#0B1120] px-2.5 py-1 text-xs"
                  >
                    {algo}
                  </span>
                ))}
              </div>
              <p className="mt-4 text-xs text-slate-600 dark:text-[#94A3B8]">
                <strong className="text-slate-800 dark:text-[#F8FAFC]">Metrics:</strong> {fam.metrics}
              </p>
            </GlassCard>
          ))}
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FORMATS.map((fmt) => (
            <GlassCard key={fmt.ext} className="p-5">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-5 w-5 text-[#00D4FF]" />
                <span className="font-display font-bold">.{fmt.ext}</span>
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-[#94A3B8]">{fmt.desc}</p>
            </GlassCard>
          ))}
        </div>
      </section>

      {/* Technology Stack & FAQ */}
      <section id="about" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <Badge variant="cyan">Open-Source Architecture</Badge>
            <h2 className="font-display text-3xl font-bold tracking-tight">Technology Stack</h2>
            <p className="text-sm text-slate-600 dark:text-[#94A3B8]">
              Engineered for Windows 11, VS Code, and Docker with SQLite local persistence and optional PostgreSQL and Ollama extensions.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              {TECH_STACK.map((tech) => (
                <Badge key={tech} variant="neutral">{tech}</Badge>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <h2 className="font-display text-2xl font-bold tracking-tight mb-4">
              Frequently Asked Questions
            </h2>
            {FAQS.map((item, idx) => {
              const open = openFaq === idx;
              return (
                <GlassCard key={item.q} className="overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : idx)}
                    className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-semibold"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180 text-[#00D4FF]' : ''}`}
                    />
                  </button>
                  {open && (
                    <div className="border-t border-slate-200 dark:border-slate-800 px-5 py-3.5 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                      {item.a}
                    </div>
                  )}
                </GlassCard>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white/60 dark:bg-[#0B1120]/70">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-slate-600 dark:text-[#94A3B8] sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <NexusLogo compact />
            <span>From Raw Data to Intelligent Decisions.</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#features" className="hover:text-[#00D4FF]">Features</a>
            <a href="#how-it-works" className="hover:text-[#00D4FF]">Workflow</a>
            <Link to="/login" className="hover:text-[#00D4FF]">Login</Link>
            <a
              href="https://github.com/nexus-ai-platform/nexus-ai"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[#00D4FF]"
            >
              <GitBranch className="h-3.5 w-3.5" />
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
