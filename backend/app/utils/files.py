"""Safe path resolution, filename sanitization, and JSON numeric sanitization."""

import math
from pathlib import Path
import re
from typing import Any

from fastapi import HTTPException, status
import numpy as np
import pandas as pd

SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_filename(filename: str) -> str:
    base = Path(filename or "dataset.csv").name
    cleaned = SAFE_NAME_RE.sub("_", base).strip("._")
    return cleaned[:120] or "dataset.csv"


def ensure_within_base(base_dir: Path, target_path: Path) -> Path:
    resolved_base = base_dir.resolve()
    resolved_target = target_path.resolve()
    if not resolved_target.is_relative_to(resolved_base):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage path detected.",
        )
    return resolved_target


def sanitize_for_json(obj: Any) -> Any:
    """Recursively convert NaN/Inf/NumPy/Pandas scalars into strict JSON-safe primitives."""
    if obj is None:
        return None
    if isinstance(obj, bool):
        return obj
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    if isinstance(obj, (int, np.integer)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        val = float(obj)
        if math.isnan(val) or math.isinf(val):
            return None
        return round(val, 6)
    if isinstance(obj, (pd.Timestamp,)):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {str(k): sanitize_for_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, np.ndarray, pd.Series, pd.Index)):
        return [sanitize_for_json(v) for v in list(obj)]
    if pd.isna(obj):
        return None
    return obj
