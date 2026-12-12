# NEXUS AI — System Architecture

## 1. High-Level Architecture

NEXUS AI uses a decoupled client-server architecture designed for local Windows 11 execution, reproducible ML pipelines, and optional Docker deployment:

```text
+-------------------------------------------------------------------------+
|                        FRONTEND (React 18 + Vite + TS)                  |
|  - Landing (Three.js/R3F WebGL Neural Sphere + GSAP + Framer Motion)    |
|  - Enterprise Dashboard (Tailwind + shadcn/ui + Zustand + TanStack Query)|
|  - 2D/3D Analytics (Plotly.js + Recharts + R3F)                         |
|  - WebSocket Client (Live AutoML Progress) & SSE/Streaming Chat Client  |
+-----------------------------------+-------------------------------------+
                                    | HTTPS / HTTP REST (/api/v1/*) & WS
                                    v
+-------------------------------------------------------------------------+
|                     BACKEND API (FastAPI + Uvicorn)                     |
|  - Security Layer: Argon2id, JWT Access, HTTP-only Refresh Rotation     |
|  - RBAC & Object-Level Authorization + SlowAPI Rate Limiting            |
|  - Validation: Pydantic v2 Schemas + Safe Path / File Upload Guards     |
+--------+-----------------+------------------+----------------+----------+
         |                 |                  |                |
         v                 v                  v                v
+----------------+ +---------------+ +----------------+ +-----------------+
|  data_engine   | |   ml_engine   | |   ai_engine    | |    reporting    |
| Pandas/Sklearn | | Sklearn/XGB/  | | Ollama Client  | | ReportLab PDF   |
| Profiling, QA  | | LGBM/SHAP/    | | Allowlisted    | | CSV/XLSX/JSON/  |
| Cleaning/Undo  | | Statsmodels   | | Analytical Tool| | PNG Exporters   |
+--------+-------+ +-------+-------+ +-------+--------+ +--------+--------+
         |                 |                 |                   |
         +-----------------+--------+--------+-------------------+
                                    |
                                    v
+-------------------------------------------------------------------------+
|                    PERSISTENCE & WORKER LAYER                           |
|  - SQLAlchemy 2.0 + Alembic (SQLite WAL default / PostgreSQL optional)  |
|  - Bounded Thread/Process Worker Pool (Job Queue, Cancellation, Limits) |
|  - Protected Local Storage (UUID-named datasets, joblib pipelines, PDFs)|
+-------------------------------------------------------------------------+
```

---

## 2. Backend Module Breakdown (`backend/app/`)

| Directory | Responsibility |
|---|---|
| `api/` | Versioned FastAPI routers (`/api/v1/auth`, `projects`, `datasets`, `cleaning`, `analytics`, `ml`, `assistant`, `reports`, `autonomous`, `system`) and WebSocket endpoints. |
| `core/` | Settings (`pydantic-settings`), JWT & Argon2 security utilities, rate limiter, structured logging with secret redaction, custom exceptions. |
| `database/` | SQLAlchemy engine, session lifecycle, Base declarative class, WAL mode pragma for SQLite. |
| `models/` | 16 normalized ORM models with foreign keys, ownership checks, timestamps, and indexes. |
| `schemas/` | Typed Pydantic v2 request/response DTOs. |
| `services/` | Business orchestration & strict user/project ownership enforcement. |
| `data_engine/` | Safe file parsing (`csv`, `xlsx`, `json`, `tsv`), column type inference, cached EDA profiling, transparent quality scoring, versioned cleaning & undo. |
| `ml_engine/` | Leakage-free `Pipeline` + `ColumnTransformer` builders, model registry (Classification, Regression, Clustering, Forecasting), HPO (`GridSearchCV`, `RandomizedSearchCV`, `Optuna`), held-out evaluation, SHAP & permutation/PDP explainability, prediction runner. |
| `ai_engine/` | Ollama REST/streaming client, hardware-aware default model suggestion, deterministic fallback engine, allowlisted analytical tool dispatcher (anti-injection, no `eval`/SQL execution). |
| `reporting/` | ReportLab PDF builder with real embedded charts, tables, executive narrative, and JSON/CSV/XLSX/PNG exports. |
| `workers/` | Bounded `ThreadPoolExecutor` / async job registry tracking progress, elapsed time, cancellation flags, and WebSocket event broadcasts. |
| `utils/` | Path traversal guards, safe filename sanitizer, sampling helpers, numeric JSON sanitization (`NaN`/`Inf` -> `null`). |

---

## 3. Frontend Module Breakdown (`frontend/src/`)

| Directory | Responsibility |
|---|---|
| `components/ui/` | Accessible shadcn/ui-styled primitives (Button, Card, Input, Dialog, Tabs, Badge, Skeleton, Toast). |
| `components/three/` | Three.js / React Three Fiber 3D AI Neural Sphere (with custom GLSL shaders + adaptive particle counts + non-WebGL fallback) and 3D analytics scenes. |
| `components/charts/` | Lazy-loaded `PlotlyChart` wrapper (`plotly.js-dist-min`), Recharts wrappers, SHAP summary/waterfall plots, radar & 3D studio charts. |
| `components/layout/` | Public navbar/footer, authenticated Dashboard shell with collapsible 15-item sidebar, theme toggle, reduced-motion provider. |
| `pages/` | Route-level lazy-loaded views (Landing, Auth, Overview, Projects, Datasets, Cleaning, EDA, 3D Studio, AutoML, Comparison, Predictions, Assistant, Explainable AI, Autonomous Workflow, Reports, Activity, Settings). |
| `stores/` | Zustand stores for auth session (in-memory access token), theme/motion preferences, and active project context. |
| `services/` | Axios client with automatic silent refresh-token interceptor and typed API modules. |
| `hooks/` | TanStack Query hooks and WebSocket training-progress hooks. |

---

## 4. Security & Data Isolation Model

1. **Authentication:** Passwords hashed with `argon2-cffi`. Access tokens (`JWT`, short-lived 15m) held in memory; refresh tokens (7d) stored in `HttpOnly`, `SameSite=Lax` cookies with DB-stored token hash rotation and revocation on logout/reuse.
2. **Authorization:** Every endpoint verifies `resource.user_id == current_user.id` (or explicit admin role where appropriate) before reading metadata or storage files.
3. **File & Execution Safety:**
   - Uploaded files are validated by extension, size limit, and parser checks, then written using server-generated UUID paths inside `storage/uploads/{user_id}/{dataset_id}/`.
   - Excel workbooks check sheet/row/cell bounds to mitigate XML/zip-bomb abuse.
   - Zero `eval`, `exec`, `pickle.loads` on untrusted files; ML artifacts use internally generated `joblib` bundles stored under `storage/models/{user_id}/` and referenced by DB ID.
   - AI assistant never executes model-generated Python or SQL; only validated, allowlisted Pandas analytical primitives are callable.
