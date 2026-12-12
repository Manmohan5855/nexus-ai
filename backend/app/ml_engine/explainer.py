"""Explainable AI module using bounded SHAP, permutation importance, and partial dependence."""

from typing import Any
import numpy as np
import pandas as pd
import shap
from sklearn.inspection import partial_dependence, permutation_importance

from app.utils.files import sanitize_for_json


def _get_transformed_feature_names(prep, raw_cols: list[str]) -> list[str]:
    try:
        return [str(n) for n in prep.get_feature_names_out()]
    except Exception:
        return raw_cols


def explain_trained_model(bundle: dict[str, Any], row_index: int = 0) -> dict[str, Any]:
    task_type = bundle["task_type"]
    if task_type in ("clustering", "forecasting"):
        return {
            "supported": False,
            "task_type": task_type,
            "message": f"SHAP feature attribution applies to supervised tabular classification and regression models (not {task_type}).",
            "disclaimer": "Feature attributions indicate associative model contributions, not causal effects.",
        }

    pipe = bundle["pipeline"]
    X_bg: pd.DataFrame = bundle.get("X_background")
    if X_bg is None or X_bg.empty:
        return {"supported": False, "message": "No background sample saved with this model."}

    X_sample = X_bg.head(60).copy()
    prep = pipe.named_steps["prep"]
    model = pipe.named_steps["model"]
    X_trans = prep.transform(X_sample)
    if hasattr(X_trans, "toarray"):
        X_trans = X_trans.toarray()
    X_trans = np.asarray(X_trans, dtype=float)
    feat_names = _get_transformed_feature_names(prep, list(X_sample.columns))

    shap_values_arr: np.ndarray | None = None
    expected_value: float = 0.0
    method_used = "shap"

    try:
        model_name = type(model).__name__.lower()
        if any(k in model_name for k in ("forest", "tree", "gradientboosting", "xgb", "lgbm")):
            explainer = shap.TreeExplainer(model)
            sv = explainer.shap_values(X_trans)
            ev = explainer.expected_value
        elif any(k in model_name for k in ("logistic", "linear", "ridge", "lasso")):
            explainer = shap.LinearExplainer(model, X_trans)
            sv = explainer.shap_values(X_trans)
            ev = explainer.expected_value
        else:
            bg_small = X_trans[:20]
            fn = model.predict_proba if hasattr(model, "predict_proba") else model.predict
            explainer = shap.KernelExplainer(fn, bg_small)
            sv = explainer.shap_values(X_trans[:20], nsamples=50)
            ev = explainer.expected_value

        if isinstance(sv, list):
            sv_arr = np.asarray(sv[min(1, len(sv) - 1)])
            expected_value = float(ev[min(1, len(ev) - 1)]) if isinstance(ev, (list, np.ndarray)) else float(ev)
        else:
            sv_arr = np.asarray(sv)
            if sv_arr.ndim == 3:
                sv_arr = sv_arr[:, :, min(1, sv_arr.shape[2] - 1)]
            expected_value = float(ev[0]) if isinstance(ev, (list, np.ndarray)) and len(ev) > 0 else float(ev)
        shap_values_arr = sv_arr
    except Exception:
        method_used = "permutation_fallback"

    # Global importance
    global_importance: list[dict[str, Any]] = []
    local_waterfall: list[dict[str, Any]] = []
    summary_points: list[dict[str, Any]] = []

    if shap_values_arr is not None and shap_values_arr.ndim == 2:
        mean_abs = np.mean(np.abs(shap_values_arr), axis=0)
        for name, imp in zip(feat_names, mean_abs):
            global_importance.append({"feature": name, "importance": float(imp)})
        global_importance.sort(key=lambda d: d["importance"], reverse=True)

        idx = max(0, min(row_index, len(shap_values_arr) - 1))
        for name, val, f_val in zip(feat_names, shap_values_arr[idx], X_trans[idx]):
            local_waterfall.append(
                {"feature": name, "shap_value": float(val), "feature_value": float(f_val)}
            )
        local_waterfall.sort(key=lambda d: abs(d["shap_value"]), reverse=True)

        for item in global_importance[:8]:
            f_idx = feat_names.index(item["feature"])
            summary_points.append(
                {
                    "feature": item["feature"],
                    "shap_values": shap_values_arr[:40, f_idx].tolist(),
                    "feature_values": X_trans[:40, f_idx].tolist(),
                }
            )
    elif hasattr(model, "feature_importances_"):
        for name, imp in zip(feat_names, model.feature_importances_):
            global_importance.append({"feature": name, "importance": float(imp)})
        global_importance.sort(key=lambda d: d["importance"], reverse=True)
    elif hasattr(model, "coef_"):
        coef = np.abs(np.asarray(model.coef_)).ravel()[: len(feat_names)]
        for name, imp in zip(feat_names, coef):
            global_importance.append({"feature": name, "importance": float(imp)})
        global_importance.sort(key=lambda d: d["importance"], reverse=True)

    # Permutation importance on background sample (predicted target proxy if no y saved)
    perm_importance_list: list[dict[str, Any]] = []
    try:
        y_proxy = pipe.predict(X_sample)
        perm = permutation_importance(pipe, X_sample, y_proxy, n_repeats=4, random_state=42)
        for col, mean_imp in zip(X_sample.columns, perm.importances_mean):
            perm_importance_list.append({"feature": str(col), "importance": float(mean_imp)})
        perm_importance_list.sort(key=lambda d: d["importance"], reverse=True)
    except Exception:
        pass

    # Partial dependence for top numeric raw feature
    pdp_data: dict[str, Any] | None = None
    num_raw = [c for c in X_sample.columns if pd.api.types.is_numeric_dtype(X_sample[c])]
    if num_raw:
        top_raw = num_raw[0]
        if perm_importance_list:
            for item in perm_importance_list:
                if item["feature"] in num_raw:
                    top_raw = item["feature"]
                    break
        try:
            pdp_res = partial_dependence(pipe, X_sample, features=[top_raw], grid_resolution=15)
            pdp_data = {
                "feature": top_raw,
                "grid": pdp_res["grid_values"][0].tolist(),
                "average": np.asarray(pdp_res["average"][0]).tolist(),
            }
        except Exception:
            pdp_data = None

    top_feats = [g["feature"] for g in global_importance[:3]]
    narrative = (
        f"Top contributing features in this model are {', '.join(top_feats)}. "
        "These attributions reflect how the trained pipeline weights associations in the data, not causal proof."
        if top_feats
        else "Feature attribution summary computed."
    )

    return sanitize_for_json(
        {
            "supported": True,
            "method": method_used,
            "task_type": task_type,
            "expected_value": expected_value,
            "global_importance": global_importance[:15],
            "local_waterfall": local_waterfall[:12],
            "shap_summary": summary_points,
            "permutation_importance": perm_importance_list[:15],
            "partial_dependence": pdp_data,
            "plain_language_summary": narrative,
            "disclaimer": (
                "Explainability outputs measure statistical feature contribution within this specific model "
                "and do not establish causal relationships."
            ),
        }
    )
