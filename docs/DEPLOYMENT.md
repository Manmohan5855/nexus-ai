# Deployment

## Docker Compose

Build and start the complete local stack:

```powershell
docker compose up --build
```

Open `http://localhost`. The backend is available internally at port `8000`, with its `/api/v1/health` endpoint used for container health checks.

Persistent dataset, model, report, and database storage is kept in the `nexus-storage` named volume.

## Render

The root `render.yaml` defines a Render Blueprint with:

- A PostgreSQL database and automatic Alembic migrations.
- A Dockerized FastAPI service with a 1 GB persistent disk for uploads, processed data, models, and reports.
- A static Vite frontend configured to call the API over HTTPS/WSS.

To deploy, push the repository to GitHub, sign in to Render, choose **New → Blueprint**, select this repository, inspect the displayed resource plans and charges, and apply the Blueprint. Set or confirm the expected `nexus-ai` and `nexus-ai-api` service URLs if Render reports those names are already in use; the frontend `VITE_API_BASE_URL`, `VITE_WS_BASE_URL`, and backend `CORS_ORIGINS` must match the generated URLs. The Render PostgreSQL service and API disk are persistent paid resources.

## Configuration

Copy `.env.example` to `.env` for local development. For production:

- Replace `JWT_SECRET_KEY` with a strong random value.
- Set `COOKIE_SECURE=true` behind HTTPS.
- Restrict `CORS_ORIGINS` to the deployed frontend origin.
- Set `DATABASE_URL` to a managed PostgreSQL URL when needed.
- Use HTTPS and persistent volumes for `/app/storage`.
- Keep Ollama on a private network and enable it only when the configured endpoint is available.
