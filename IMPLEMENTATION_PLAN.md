# NEXUS AI — Implementation Plan

**Project:** NEXUS AI — Autonomous Data Scientist  
**Tagline:** *From Raw Data to Intelligent Decisions.*  
**Target Environments:** Windows 11 (VS Code, PowerShell), Docker Compose, Optional Local Ollama  

---

## 1. Executive Vision & Core Principles

NEXUS AI is a full-stack, production-oriented autonomous data science platform built exclusively on free and open-source technologies. Users can register securely, manage isolated data science projects, upload real datasets (`CSV`, `XLSX`, `JSON`, `TSV`), run transparent data quality profiling and versioned cleaning pipelines, perform automated exploratory data analysis (EDA), explore interactive 2D and 3D visualizations, train and compare machine learning models with leakage-free Scikit-learn/XGBoost/LightGBM/Statsmodels pipelines, explain predictions with SHAP, generate single and batch predictions, converse with a local Ollama-powered (or deterministic fallback) AI Data Assistant, run an end-to-end node-based Autonomous Analysis workflow, and export professional PDF/CSV/Excel/JSON/PNG reports.

### Non-Negotiable Constraints
- **Zero Paid APIs:** No OpenAI, Gemini, or Anthropic API keys required.
- **Offline/Ollama-Optional:** Core analytics, AutoML, SHAP, and reporting run 100% locally without Ollama; when Ollama is running locally (`http://localhost:11434`), local models (`qwen2.5:3b`, `qwen2.5:7b`, `llama3.2:3b`) enhance the AI Data Assistant.
- **No Fabricated Analytics:** Every statistic, chart, metric, prediction, and explanation is computed from actual dataset files. Demo mode uses documented, reproducible Scikit-learn and seeded synthetic datasets clearly marked as demonstration data.
- **Security by Design:** Argon2id password hashing, JWT access tokens + HTTP-only rotating refresh tokens, object-level ownership checks on every resource, strict path traversal protection, spreadsheet decompression/size limits, and zero `eval`/`exec` or untrusted pickle loading.

---

## 2. System Requirements

### Local Development (Windows 11 / VS Code)
- **OS:** Windows 11 (64-bit)
- **Python:** 3.11.x (verified `3.11.9`)
- **Node.js:** 20+ LTS or 24.x (verified `v24.12.0`, `npm 11.6.2`)
- **Database:** SQLite 3 (bundled with Python, zero setup) or optional PostgreSQL 15+
- **Hardware:** Standard laptop (8 GB+ RAM recommended; no dedicated GPU required)
- **Optional:** Ollama (`https://ollama.com`) for local LLM inference (`qwen2.5:3b` / `llama3.2:3b`), Docker Desktop for containerized deployment

---

## 3. Phased Implementation Sequence

### Phase 1 — Planning and Initialization *(Current)*
- Inspect local toolchain (Python 3.11.9, Node v24.12.0, npm 11.6.2, Git 2.53.0).
- Establish directory structure (`frontend/`, `backend/`, `datasets/`, `storage/`, `scripts/`, `docs/`, `.github/workflows/`).
- Write `IMPLEMENTATION_PLAN.md`, `ARCHITECTURE.md`, `TASK_CHECKLIST.md`, `.env.example`, `.gitignore`, `LICENSE`.
- Pin backend dependencies (`backend/requirements.txt`) and frontend dependencies (`frontend/package.json`).
- Bootstrap minimal FastAPI `/api/v1/health` + `/api/v1/system/capabilities` and Vite React shell; verify Python venv, npm install, and smoke tests.

### Phase 2 — Premium Frontend & Design System
- Configure Tailwind CSS + custom NEXUS AI design tokens (`#050816`, `#0B1120`, `#111827`, `#00D4FF`, `#8B5CF6`, `#10B981`, `#F8FAFC`, `#94A3B8`) and Inter / Space Grotesk fonts.
- Implement dark/light theme toggle, reduced-motion accessibility support, glassmorphic UI primitives, toast notifications, and skeleton loaders.
- Build the public landing page with interactive WebGL 3D neural-sphere hero (`Three.js` + `React Three Fiber` + custom GLSL particle/network shaders + lightweight non-WebGL fallback), GSAP/Framer Motion scroll sections, FAQ, and footer.
- Build the responsive enterprise dashboard shell with 15-item sidebar navigation, empty states, and interactive 3D preview widget.

### Phase 3 — Authentication & Database Architecture
- Implement normalized SQLAlchemy 2.0 models (16 tables) and Alembic migrations (`backend/migrations/`).
- Implement Argon2id password hashing, JWT access tokens, rotating HTTP-only refresh cookies with DB revocation, RBAC (`user`, `admin`), rate limiting (`slowapi`), and profile/password endpoints.
- Implement `/auth/*` endpoints and frontend Login, Register, Profile, Session Management, and ProtectedRoute guards.
- Write backend auth + cross-user isolation tests.

### Phase 4 — Dataset Upload, Profiling & Data Cleaning Engine
- Build secure multipart upload (`CSV`, `XLSX`, `JSON`, `TSV`) with extension/MIME checks, size caps, Excel sheet selection, zip-bomb/decompression safeguards, and safe UUID-keyed storage paths.
- Build automatic schema/column profiling (numerical, categorical, boolean, datetime, missing, duplicates, potential IDs, constants, candidate targets) + cached profile retrieval.
- Build transparent Data Quality Score (completeness, uniqueness, validity, consistency).
- Build Pandas + Scikit-learn cleaning pipeline (imputation strategies, IQR/Z-score/IsolationForest outliers, scaling, encoding, whitespace/type fixes, column rename) with preview, approval, versioned dataset preservation, and transformation-history undo.
- Generate and seed documented sample datasets (`datasets/samples/`) + Demo Mode.

### Phase 5 — Automated Exploratory Data Analysis & 3D Visualization Studio
- Build EDA service computing descriptive stats, skewness, kurtosis, correlations, class distributions, outlier summaries, sampling disclosure, and rule-based insights.
- Build interactive 2D chart suite (Histogram, Bar, Pie, Donut, Box, Violin, Scatter, Line, Correlation Heatmap, Density, Pairwise) via Plotly.js & Recharts.
- Build dedicated 3D Visualization Studio with 10 visualization modes (3D scatter, 3D surface with documented interpolation/grid rules, 3D bar, 3D line, 3D point cloud, 3D PCA, 3D clustering, 3D model comparison, feature relationship network, 3D UMAP/t-SNE/MDS dimensionality reduction) + camera/opacity/palette/filter controls and PNG/data export.

### Phase 6 — Autonomous ML Studio, Training Jobs & Prediction Center
- Build leakage-free `Pipeline` + `ColumnTransformer` training engine supporting Binary/Multiclass Classification, Regression, Clustering, and Time-Series Forecasting (`scikit-learn`, `xgboost`, `lightgbm`, `statsmodels`).
- Implement GridSearchCV, RandomizedSearchCV, and optional Optuna search across Fast/Balanced/Advanced modes with bounded iterations and fixed random seeds.
- Implement bounded-concurrency background worker + WebSocket live progress streaming (`/ws/jobs/{job_id}`) + safe cancellation.
- Build Model Comparison Dashboard (leaderboard, metrics table, radar chart, 3D performance graph, validation vs. held-out test distinction).
- Build Prediction Center (schema-driven dynamic single-record form, batch CSV prediction, probability/forecast charts, history, CSV export).

### Phase 7 — Explainable AI (SHAP) & Local AI Data Assistant (Ollama)
- Integrate bounded-background SHAP (`TreeExplainer`, `LinearExplainer`, `KernelExplainer` fallback), permutation importance, and partial dependence plots with clear correlation-vs-causation disclaimers.
- Integrate local Ollama streaming chat client (`Qwen2.5 3B/7B`, `Llama 3.2 3B`) with allowlisted analytical tools (aggregation, filtering, stats, correlation, group comparison, chart recommendation), prompt-injection defense on dataset values, and deterministic rule-based fallback when Ollama is offline.

### Phase 8 — Autonomous Analysis Workflow & ReportLab PDF Reporting
- Build the 12-stage node-based Autonomous Analysis workflow with real state tracking (`Pending`, `Running`, `Completed`, `Failed`, `Awaiting approval`, `Cancelled`), human-in-the-loop approval gates for cleaning and target confirmation, and stage reruns.
- Build ReportLab PDF generator producing branded reports with real charts, tables, methodology, SHAP findings, limitations, and reproducibility metadata, alongside CSV/XLSX/JSON/PNG exports and report history.

### Phase 9 — Comprehensive Testing, Performance & Security Hardening
- Run full Pytest suite (auth, isolation, uploads, cleaning, EDA, ML, predictions, reports, limits).
- Run Vitest + React Testing Library frontend tests.
- Run Playwright end-to-end flow (`Register -> Login -> Project -> Upload -> Clean -> EDA -> Train -> Predict -> Report`) with Ollama disabled and mocked/enabled.
- Audit bundle splitting, lazy loading, 3D adaptive particle budgets, and security headers.

### Phase 10 — Deployment, CI/CD & Documentation
- Finalize `Dockerfile`s, `docker-compose.yml` (backend, frontend, optional postgres/ollama profiles, volumes, healthchecks), and `.github/workflows/ci.yml`.
- Complete `docs/` suite (Installation, Architecture, Database Schema, API, User Guide, ML Methodology, Security, Testing, Deployment, Troubleshooting, Datasets) and `README.md`.
- Perform final clean verification and deliver Phase 10 completion report.
