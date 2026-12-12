# NEXUS AI — Autonomous Data Scientist

**Tagline:** *From Raw Data to Intelligent Decisions.*

NEXUS AI is a full-stack, open-source, production-oriented AI-powered data science platform supporting dataset ingestion, data quality profiling and versioned cleaning, automated exploratory data analysis (EDA), interactive 2D and 3D visualizations, leakage-free AutoML, model comparison, SHAP explainability, single/batch predictions, optional local Ollama AI Data Assistant, an autonomous node-based analysis workflow, and downloadable PDF/CSV/Excel/JSON reports.

---

## Key Architecture & Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Three.js / React Three Fiber / Drei, GSAP, Framer Motion, Plotly.js, Recharts, D3.js, TanStack Query, Zustand, React Hook Form, Zod.
- **Backend:** Python 3.11, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.0, Alembic, WebSockets.
- **ML & Data Engine:** Pandas, NumPy, SciPy, Scikit-learn, XGBoost, LightGBM, SHAP, Statsmodels, Optuna, Joblib, ReportLab.
- **Local AI (Optional):** Ollama (`qwen2.5:3b`, `qwen2.5:7b`, `llama3.2:3b`) with deterministic analytical fallback when offline.
- **Database:** SQLite (default for local Windows development) with optional PostgreSQL support.

---

## Quick Start (Windows 11 / PowerShell)

### 1. Backend Setup
```powershell
cd c:\Projects\nexus-ai
C:\Users\cheku\AppData\Local\Python\bin\python3.11.exe -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
copy .env.example .env
```

Start the FastAPI backend:
```powershell
cd c:\Projects\nexus-ai\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend Setup
```powershell
cd c:\Projects\nexus-ai\frontend
npm install
npm run dev
```

Visit `http://localhost:5173` (API docs at `http://localhost:8000/docs`).

---

## Documentation

- [Implementation Plan](IMPLEMENTATION_PLAN.md)
- [Architecture](ARCHITECTURE.md)
- [Task Checklist](TASK_CHECKLIST.md)
- [Deployment (Docker Compose and Render)](docs/DEPLOYMENT.md)
- Render deployment is configured in [`render.yaml`](render.yaml). The Render Blueprint creates a PostgreSQL database, API service with persistent file storage, and static frontend. Persistent disks and database resources incur Render charges.

## License

MIT — see [LICENSE](LICENSE).
