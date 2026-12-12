"""Automated dataset schema profiling and transparent data quality scoring."""

from typing import Any
import numpy as np
import pandas as pd

from app.utils.files import sanitize_for_json


def _is_datetime_series(series: pd.Series) -> bool:
    if pd.api.types.is_datetime64_any_dtype(series):
        return True
    if not pd.api.types.is_object_dtype(series) and not pd.api.types.is_string_dtype(series):
        return False
    sample = series.dropna().astype(str).head(50)
    if sample.empty:
        return False
    # Avoid classifying pure numbers as dates
    if sample.str.fullmatch(r"-?\d+(\.\d+)?").all():
        return False
    parsed = pd.to_datetime(sample, errors="coerce", format="mixed")
    return float(parsed.notna().mean()) >= 0.8


def profile_dataframe(df: pd.DataFrame) -> dict[str, Any]:
    """Compute column semantic types, anomalies, target candidates, and quality score."""
    n_rows, n_cols = df.shape
    total_cells = max(n_rows * n_cols, 1)
    missing_cells = int(df.isna().sum().sum())
    duplicate_rows = int(df.duplicated().sum())

    numerical_cols: list[str] = []
    categorical_cols: list[str] = []
    boolean_cols: list[str] = []
    datetime_cols: list[str] = []
    identifier_cols: list[str] = []
    constant_cols: list[str] = []
    target_candidates: list[str] = []

    columns_detail: list[dict[str, Any]] = []
    whitespace_issue_cells = 0
    invalid_numeric_cells = 0

    for col in df.columns:
        s = df[col]
        non_null = s.dropna()
        missing_count = int(s.isna().sum())
        missing_pct = round((missing_count / max(n_rows, 1)) * 100, 2)
        unique_count = int(non_null.nunique())
        unique_ratio = unique_count / max(len(non_null), 1)

        if pd.api.types.is_bool_dtype(s):
            sem_type = "boolean"
            boolean_cols.append(col)
        elif _is_datetime_series(s):
            sem_type = "datetime"
            datetime_cols.append(col)
        elif pd.api.types.is_numeric_dtype(s):
            # Check if binary 0/1
            if unique_count <= 2 and set(non_null.unique()).issubset({0, 1}):
                sem_type = "boolean"
                boolean_cols.append(col)
            else:
                sem_type = "numerical"
                numerical_cols.append(col)
            arr = pd.to_numeric(non_null, errors="coerce").to_numpy(dtype=float)
            invalid_numeric_cells += int(np.isinf(arr).sum())
        else:
            sem_type = "categorical"
            categorical_cols.append(col)
            str_vals = non_null.astype(str)
            ws_diff = (str_vals != str_vals.str.strip()).sum()
            whitespace_issue_cells += int(ws_diff)

        is_constant = unique_count <= 1
        if is_constant:
            constant_cols.append(col)

        col_lower = col.lower()
        is_identifier = (
            not is_constant
            and n_rows >= 10
            and (
                (unique_ratio >= 0.98 and sem_type in ("categorical", "numerical") and ("id" in col_lower or col_lower in {"index", "uuid", "key"}))
                or (unique_ratio == 1.0 and sem_type == "categorical" and n_rows >= 20)
            )
        )
        if is_identifier:
            identifier_cols.append(col)

        if not is_constant and not is_identifier and sem_type != "datetime":
            if sem_type in ("boolean", "numerical") or (sem_type == "categorical" and 2 <= unique_count <= 20):
                target_candidates.append(col)

        col_summary: dict[str, Any] = {
            "name": col,
            "dtype": str(s.dtype),
            "semantic_type": sem_type,
            "missing_count": missing_count,
            "missing_pct": missing_pct,
            "unique_count": unique_count,
            "is_constant": is_constant,
            "is_identifier": is_identifier,
            "sample_values": sanitize_for_json(non_null.head(3).tolist()),
        }
        if sem_type == "numerical" and len(non_null) > 0:
            col_summary.update(
                {
                    "min": sanitize_for_json(non_null.min()),
                    "max": sanitize_for_json(non_null.max()),
                    "mean": sanitize_for_json(non_null.mean()),
                    "median": sanitize_for_json(non_null.median()),
                    "std": sanitize_for_json(non_null.std()),
                }
            )
        columns_detail.append(col_summary)

    # Transparent Data Quality Score (0 - 100)
    completeness = max(0.0, 1.0 - (missing_cells / total_cells))
    uniqueness = max(0.0, 1.0 - (duplicate_rows / max(n_rows, 1)))
    validity = max(0.0, 1.0 - (invalid_numeric_cells / total_cells))
    consistency_penalties = (whitespace_issue_cells / total_cells) + (
        len(constant_cols) / max(n_cols, 1)
    ) * 0.25
    consistency = max(0.0, 1.0 - consistency_penalties)

    quality_score = round(
        (completeness * 0.40 + uniqueness * 0.25 + validity * 0.20 + consistency * 0.15) * 100,
        2,
    )

    return sanitize_for_json(
        {
            "shape": {"rows": n_rows, "columns": n_cols},
            "missing_cells": missing_cells,
            "missing_pct": round((missing_cells / total_cells) * 100, 2),
            "duplicate_rows": duplicate_rows,
            "quality_score": quality_score,
            "quality_breakdown": {
                "completeness": round(completeness * 100, 2),
                "uniqueness": round(uniqueness * 100, 2),
                "validity": round(validity * 100, 2),
                "consistency": round(consistency * 100, 2),
            },
            "column_groups": {
                "numerical": numerical_cols,
                "categorical": categorical_cols,
                "boolean": boolean_cols,
                "datetime": datetime_cols,
                "identifiers": identifier_cols,
                "constants": constant_cols,
                "target_candidates": target_candidates,
            },
            "columns": columns_detail,
        }
    )
