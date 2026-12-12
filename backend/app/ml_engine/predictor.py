"""Prediction engine using internally generated trusted joblib pipeline bundles."""

from pathlib import Path
from typing import Any
from fastapi import HTTPException
import joblib
import numpy as np
import pandas as pd

from app.core.config import get_settings
from app.utils.files import ensure_within_base, sanitize_for_json


def load_trusted_bundle(artifact_path: str, user_id: str) -> dict[str, Any]:
    settings = get_settings()
    user_models_dir = settings.storage_path / "models" / user_id
    safe_path = ensure_within_base(user_models_dir, Path(artifact_path))
    if not safe_path.exists():
        raise HTTPException(status_code=404, detail="Trained model artifact not found.")
    return joblib.load(safe_path)


def predict_single_record(bundle: dict[str, Any], features: dict[str, Any]) -> dict[str, Any]:
    task_type = bundle["task_type"]
    if task_type == "forecasting":
        steps = max(1, min(60, int(features.get("horizon_steps", 5))))
        model = bundle["pipeline"]
        if hasattr(model, "forecast"):
            fc = np.asarray(model.forecast(steps=steps)).tolist()
        else:
            hist = list(bundle.get("last_values", [0.0, 0.0, 0.0]))
            fc = []
            for _ in range(steps):
                nxt = float(model.predict(np.array([[hist[-1], hist[-2], hist[-3]]]))[0])
                fc.append(nxt)
                hist.append(nxt)
        return sanitize_for_json(
            {
                "task_type": task_type,
                "horizon_steps": steps,
                "forecast": fc,
                "note": "Forecast values are model extrapolations subject to horizon uncertainty.",
            }
        )

    schema_features = bundle["feature_schema"]["features"]
    row: dict[str, Any] = {}
    for f in schema_features:
        name = f["name"]
        if name not in features or features[name] in ("", None):
            raise HTTPException(status_code=422, detail=f"Missing required feature '{name}'.")
        val = features[name]
        if f["kind"] == "numerical":
            try:
                row[name] = float(val)
            except (TypeError, ValueError) as exc:
                raise HTTPException(status_code=422, detail=f"Feature '{name}' must be numerical.") from exc
        else:
            row[name] = str(val)

    df_in = pd.DataFrame([row])
    pipe = bundle["pipeline"]
    pred = pipe.predict(df_in)[0]

    label_encoder = bundle.get("label_encoder")
    if label_encoder is not None:
        pred_label = str(label_encoder.inverse_transform([int(pred)])[0])
    else:
        pred_label = sanitize_for_json(pred)

    probabilities = None
    if hasattr(pipe, "predict_proba") and task_type in ("binary_classification", "multiclass_classification"):
        probs = pipe.predict_proba(df_in)[0]
        classes = (
            label_encoder.classes_.tolist()
            if label_encoder is not None
            else [str(i) for i in range(len(probs))]
        )
        probabilities = {str(c): round(float(p), 4) for c, p in zip(classes, probs)}

    return sanitize_for_json(
        {
            "task_type": task_type,
            "prediction": pred_label,
            "probabilities": probabilities,
            "probability_disclaimer": (
                "Raw model probabilities are uncalibrated scores and not guaranteed calibrated confidence."
                if probabilities is not None
                else None
            ),
        }
    )


def predict_batch_dataframe(bundle: dict[str, Any], df: pd.DataFrame) -> pd.DataFrame:
    if bundle["task_type"] == "forecasting":
        raise HTTPException(status_code=400, detail="Batch CSV prediction is for tabular supervised/clustering models.")

    schema_features = bundle["feature_schema"]["features"]
    required_names = [f["name"] for f in schema_features]
    missing = [c for c in required_names if c not in df.columns]
    if missing:
        raise HTTPException(
            status_code=422,
            detail=f"Uploaded CSV is missing required feature columns: {', '.join(missing)}",
        )

    X_in = df[required_names].copy()
    for f in schema_features:
        if f["kind"] == "numerical":
            X_in[f["name"]] = pd.to_numeric(X_in[f["name"]], errors="coerce")
        else:
            X_in[f["name"]] = X_in[f["name"]].astype(str)

    pipe = bundle["pipeline"]
    preds = pipe.predict(X_in)
    label_encoder = bundle.get("label_encoder")
    if label_encoder is not None:
        preds = label_encoder.inverse_transform(preds.astype(int))

    out = df.copy()
    out["nexus_prediction"] = preds

    if hasattr(pipe, "predict_proba"):
        probs = pipe.predict_proba(X_in)
        classes = (
            label_encoder.classes_.tolist()
            if label_encoder is not None
            else [str(i) for i in range(probs.shape[1])]
        )
        for idx, cls in enumerate(classes):
            out[f"prob_{cls}"] = np.round(probs[:, idx], 4)

    return out
