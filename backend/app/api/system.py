"""System health and runtime capabilities endpoints."""

import importlib.util
from datetime import datetime, timezone
from fastapi import APIRouter
import httpx

from app.core.config import get_settings

router = APIRouter(tags=["System"])


def _has_package(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


@router.get("/health")
async def health_check():
    """Return service liveness and timestamp."""
    settings = get_settings()
    return {
        "status": "healthy",
        "service": settings.APP_NAME,
        "environment": settings.APP_ENV,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/system/capabilities")
async def system_capabilities():
    """Inspect available local ML libraries and optional Ollama status."""
    settings = get_settings()
    ollama_available = False
    ollama_models: list[str] = []

    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            resp = await client.get(f"{settings.OLLAMA_BASE_URL}/api/tags")
            if resp.status_code == 200:
                ollama_available = True
                data = resp.json()
                ollama_models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
    except Exception:
        ollama_available = False

    return {
        "core_analytics": True,
        "supported_formats": ["csv", "xlsx", "json", "tsv"],
        "max_upload_size_mb": settings.MAX_UPLOAD_SIZE_MB,
        "libraries": {
            "pandas": _has_package("pandas"),
            "scikit_learn": _has_package("sklearn"),
            "xgboost": _has_package("xgboost"),
            "lightgbm": _has_package("lightgbm"),
            "shap": _has_package("shap"),
            "statsmodels": _has_package("statsmodels"),
            "optuna": _has_package("optuna"),
            "reportlab": _has_package("reportlab"),
        },
        "ollama": {
            "available": ollama_available,
            "base_url": settings.OLLAMA_BASE_URL,
            "default_model": settings.OLLAMA_DEFAULT_MODEL,
            "installed_models": ollama_models,
            "fallback_mode": "deterministic_analytical_assistant" if not ollama_available else "ollama_local_llm",
        },
    }
