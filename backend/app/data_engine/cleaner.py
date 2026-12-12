"""Versioned Pandas + Scikit-learn data quality and cleaning pipeline."""

from typing import Any
from fastapi import HTTPException, status
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import MinMaxScaler, OrdinalEncoder, RobustScaler, StandardScaler

from app.data_engine.profiler import profile_dataframe
from app.utils.files import sanitize_for_json


def suggest_cleaning_plan(df: pd.DataFrame, profile: dict[str, Any]) -> list[dict[str, Any]]:
    """Generate a transparent, non-destructive recommended cleaning plan from profile findings."""
    plan: list[dict[str, Any]] = []

    if profile.get("duplicate_rows", 0) > 0:
        plan.append({"operation": "drop_duplicates", "params": {}, "reason": f"Detected {profile['duplicate_rows']} duplicate rows."})

    cat_cols = profile.get("column_groups", {}).get("categorical", [])
    ws_cols = []
    for col in cat_cols:
        if col in df.columns:
            s = df[col].dropna().astype(str)
            if (s != s.str.strip()).any():
                ws_cols.append(col)
    if ws_cols:
        plan.append({"operation": "trim_whitespace", "params": {"columns": ws_cols}, "reason": f"Leading/trailing whitespace found in {', '.join(ws_cols)}."})

    for col_info in profile.get("columns", []):
        if col_info["missing_count"] > 0:
            col_name = col_info["name"]
            strategy = "median" if col_info["semantic_type"] == "numerical" else "mode"
            plan.append({
                "operation": "impute",
                "params": {"columns": [col_name], "strategy": strategy},
                "reason": f"Column '{col_name}' has {col_info['missing_count']} missing values ({col_info['missing_pct']}%).",
            })

    return plan


def apply_cleaning_operations(
    df: pd.DataFrame, operations: list[dict[str, Any]]
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    """Execute validated cleaning operations on a copy of df and record execution logs."""
    work = df.copy()
    execution_notes: list[dict[str, Any]] = []

    for step in operations:
        op = step.get("operation", "")
        params = step.get("params") or {}
        cols: list[str] = [c for c in (params.get("columns") or []) if c in work.columns]

        if op == "drop_duplicates":
            before = len(work)
            work = work.drop_duplicates().reset_index(drop=True)
            execution_notes.append({"operation": op, "removed_rows": before - len(work)})

        elif op == "trim_whitespace":
            target_cols = cols or [c for c in work.columns if work[c].dtype == object]
            for c in target_cols:
                mask = work[c].notna()
                work.loc[mask, c] = work.loc[mask, c].astype(str).str.strip()
            execution_notes.append({"operation": op, "columns": target_cols})

        elif op == "normalize_case":
            case_mode = params.get("mode", "title")
            target_cols = cols or [c for c in work.columns if work[c].dtype == object]
            for c in target_cols:
                mask = work[c].notna()
                s = work.loc[mask, c].astype(str).str.strip()
                if case_mode == "lower":
                    work.loc[mask, c] = s.str.lower()
                elif case_mode == "upper":
                    work.loc[mask, c] = s.str.upper()
                else:
                    work.loc[mask, c] = s.str.title()
            execution_notes.append({"operation": op, "mode": case_mode, "columns": target_cols})

        elif op == "rename_column":
            old_name = params.get("old_name")
            new_name = str(params.get("new_name") or "").strip()
            if not old_name or old_name not in work.columns or not new_name:
                raise HTTPException(status_code=400, detail="Valid old_name and new_name are required.")
            if new_name in work.columns and new_name != old_name:
                raise HTTPException(status_code=400, detail=f"Column '{new_name}' already exists.")
            work = work.rename(columns={old_name: new_name})
            execution_notes.append({"operation": op, "from": old_name, "to": new_name})

        elif op == "cast_type":
            target_type = params.get("target_type", "string")
            if not cols:
                raise HTTPException(status_code=400, detail="Select at least one column for cast_type.")
            for c in cols:
                if target_type == "numeric":
                    work[c] = pd.to_numeric(work[c], errors="coerce")
                elif target_type == "datetime":
                    work[c] = pd.to_datetime(work[c], errors="coerce", format="mixed")
                elif target_type == "boolean":
                    work[c] = work[c].astype(str).str.lower().isin({"1", "true", "yes", "y"})
                else:
                    work[c] = work[c].astype(str)
            execution_notes.append({"operation": op, "target_type": target_type, "columns": cols})

        elif op == "impute":
            strategy = params.get("strategy", "median")
            target_cols = cols or list(work.columns)
            if strategy == "drop_rows":
                before = len(work)
                work = work.dropna(subset=target_cols).reset_index(drop=True)
                execution_notes.append({"operation": op, "strategy": strategy, "dropped_rows": before - len(work)})
            else:
                for c in target_cols:
                    if strategy in ("mean", "median"):
                        num_s = pd.to_numeric(work[c], errors="coerce")
                        fill_val = num_s.mean() if strategy == "mean" else num_s.median()
                        if pd.notna(fill_val):
                            work[c] = num_s.fillna(fill_val)
                    elif strategy == "mode":
                        modes = work[c].dropna().mode()
                        if not modes.empty:
                            work[c] = work[c].fillna(modes.iloc[0])
                    elif strategy == "constant":
                        work[c] = work[c].fillna(params.get("fill_value", "Unknown"))
                    elif strategy == "ffill":
                        work[c] = work[c].ffill()
                    elif strategy == "bfill":
                        work[c] = work[c].bfill()
                execution_notes.append({"operation": op, "strategy": strategy, "columns": target_cols})

        elif op == "outliers":
            method = params.get("method", "iqr")
            action = params.get("action", "clip")  # clip | remove
            num_cols = [c for c in (cols or work.select_dtypes(include=[np.number]).columns.tolist()) if pd.api.types.is_numeric_dtype(work[c])]
            if not num_cols:
                raise HTTPException(status_code=400, detail="No numeric columns available for outlier handling.")

            if method == "isolation_forest":
                clean_sub = work[num_cols].fillna(work[num_cols].median())
                iso = IsolationForest(contamination=float(params.get("contamination", 0.05)), random_state=42)
                preds = iso.fit_predict(clean_sub)
                outlier_mask = preds == -1
                if action == "remove":
                    work = work.loc[~outlier_mask].reset_index(drop=True)
                else:
                    for c in num_cols:
                        lo, hi = work[c].quantile(0.01), work[c].quantile(0.99)
                        work[c] = work[c].clip(lo, hi)
                execution_notes.append({"operation": op, "method": method, "action": action, "flagged": int(outlier_mask.sum())})
            else:
                keep_mask = pd.Series(True, index=work.index)
                total_flagged = 0
                for c in num_cols:
                    s = pd.to_numeric(work[c], errors="coerce")
                    if method == "zscore":
                        std = s.std()
                        if std and std > 0:
                            z = (s - s.mean()) / std
                            thresh = float(params.get("threshold", 3.0))
                            lo, hi = s.mean() - thresh * std, s.mean() + thresh * std
                            flagged = z.abs() > thresh
                        else:
                            continue
                    else:  # iqr
                        q1, q3 = s.quantile(0.25), s.quantile(0.75)
                        iqr = q3 - q1
                        k = float(params.get("threshold", 1.5))
                        lo, hi = q1 - k * iqr, q3 + k * iqr
                        flagged = (s < lo) | (s > hi)

                    total_flagged += int(flagged.sum())
                    if action == "clip":
                        work[c] = s.clip(lo, hi)
                    else:
                        keep_mask &= ~flagged.fillna(False)
                if action == "remove":
                    work = work.loc[keep_mask].reset_index(drop=True)
                execution_notes.append({"operation": op, "method": method, "action": action, "flagged": total_flagged})

        elif op == "scale":
            scaler_name = params.get("scaler", "standard")
            num_cols = [c for c in (cols or work.select_dtypes(include=[np.number]).columns.tolist()) if pd.api.types.is_numeric_dtype(work[c])]
            if not num_cols:
                raise HTTPException(status_code=400, detail="Select numeric columns to scale.")
            scaler = (
                MinMaxScaler()
                if scaler_name == "minmax"
                else RobustScaler()
                if scaler_name == "robust"
                else StandardScaler()
            )
            sub = work[num_cols].copy()
            non_na_mask = sub.notna().all(axis=1)
            if non_na_mask.any():
                work.loc[non_na_mask, num_cols] = scaler.fit_transform(sub.loc[non_na_mask])
            execution_notes.append({"operation": op, "scaler": scaler_name, "columns": num_cols})

        elif op == "encode":
            encoding = params.get("encoding", "onehot")
            cat_cols = cols or work.select_dtypes(include=["object", "category"]).columns.tolist()
            if not cat_cols:
                raise HTTPException(status_code=400, detail="No categorical columns selected for encoding.")
            if encoding == "ordinal":
                enc = OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)
                filled = work[cat_cols].fillna("Missing").astype(str)
                work[cat_cols] = enc.fit_transform(filled)
            else:
                work = pd.get_dummies(work, columns=cat_cols, drop_first=False, dtype=int)
            execution_notes.append({"operation": op, "encoding": encoding, "columns": cat_cols})

        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported cleaning operation '{op}'.",
            )

    # Replace Inf with NaN for clean downstream processing
    work = work.replace([np.inf, -np.inf], np.nan)
    return work, sanitize_for_json(execution_notes)


def compare_before_after(before_df: pd.DataFrame, after_df: pd.DataFrame) -> dict[str, Any]:
    before_prof = profile_dataframe(before_df)
    after_prof = profile_dataframe(after_df)
    return sanitize_for_json(
        {
            "before": {
                "rows": before_prof["shape"]["rows"],
                "columns": before_prof["shape"]["columns"],
                "missing_cells": before_prof["missing_cells"],
                "duplicate_rows": before_prof["duplicate_rows"],
                "quality_score": before_prof["quality_score"],
            },
            "after": {
                "rows": after_prof["shape"]["rows"],
                "columns": after_prof["shape"]["columns"],
                "missing_cells": after_prof["missing_cells"],
                "duplicate_rows": after_prof["duplicate_rows"],
                "quality_score": after_prof["quality_score"],
            },
            "preview_rows": after_df.head(15).to_dict(orient="records"),
            "preview_columns": [str(c) for c in after_df.columns],
        }
    )
