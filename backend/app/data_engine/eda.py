"""Automated Exploratory Data Analysis (EDA) and 2D/3D visualization data engine."""

from typing import Any
import numpy as np
import pandas as pd
from scipy.interpolate import griddata
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.manifold import MDS, TSNE
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

from app.data_engine.profiler import profile_dataframe
from app.utils.files import sanitize_for_json

MAX_EDA_ROWS = 5000
MAX_3D_POINTS = 2500


def _sample_df(df: pd.DataFrame, max_rows: int = MAX_EDA_ROWS) -> tuple[pd.DataFrame, bool]:
    if len(df) <= max_rows:
        return df, False
    return df.sample(n=max_rows, random_state=42), True


def compute_eda_report(df: pd.DataFrame) -> dict[str, Any]:
    """Compute real descriptive stats, correlations, outliers, chart recommendations, and rule-based insights."""
    profile = profile_dataframe(df)
    work, sampled = _sample_df(df, MAX_EDA_ROWS)
    num_cols = profile["column_groups"]["numerical"]
    cat_cols = profile["column_groups"]["categorical"] + profile["column_groups"]["boolean"]
    dt_cols = profile["column_groups"]["datetime"]

    descriptive_stats: list[dict[str, Any]] = []
    outlier_summaries: list[dict[str, Any]] = []

    for col in df.columns:
        s = df[col]
        non_null = s.dropna()
        mode_vals = non_null.mode()
        mode_val = mode_vals.iloc[0] if not mode_vals.empty else None
        base_stat: dict[str, Any] = {
            "column": col,
            "dtype": str(s.dtype),
            "count": int(non_null.count()),
            "missing_count": int(s.isna().sum()),
            "missing_pct": round(float(s.isna().mean() * 100), 2),
            "unique_count": int(non_null.nunique()),
            "mode": mode_val,
        }
        if col in num_cols and len(non_null) > 0:
            num_s = pd.to_numeric(non_null, errors="coerce").dropna()
            if len(num_s) > 0:
                q1 = float(num_s.quantile(0.25))
                q2 = float(num_s.quantile(0.50))
                q3 = float(num_s.quantile(0.75))
                iqr = q3 - q1
                lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
                outliers = int(((num_s < lo) | (num_s > hi)).sum())
                base_stat.update(
                    {
                        "mean": float(num_s.mean()),
                        "median": q2,
                        "std": float(num_s.std()) if len(num_s) > 1 else 0.0,
                        "variance": float(num_s.var()) if len(num_s) > 1 else 0.0,
                        "min": float(num_s.min()),
                        "max": float(num_s.max()),
                        "q1": q1,
                        "q2": q2,
                        "q3": q3,
                        "skewness": float(num_s.skew()) if len(num_s) > 2 else 0.0,
                        "kurtosis": float(num_s.kurt()) if len(num_s) > 3 else 0.0,
                    }
                )
                outlier_summaries.append(
                    {
                        "column": col,
                        "iqr_outlier_count": outliers,
                        "iqr_outlier_pct": round((outliers / max(len(num_s), 1)) * 100, 2),
                        "lower_fence": lo,
                        "upper_fence": hi,
                    }
                )
        descriptive_stats.append(base_stat)

    # Correlation Matrix
    corr_matrix: dict[str, Any] = {"columns": [], "values": []}
    strong_pairs: list[dict[str, Any]] = []
    if len(num_cols) >= 2:
        num_df = work[num_cols].apply(pd.to_numeric, errors="coerce")
        corr = num_df.corr(method="pearson").fillna(0.0)
        corr_matrix = {
            "columns": list(corr.columns),
            "values": corr.values.tolist(),
        }
        cols = list(corr.columns)
        for i in range(len(cols)):
            for j in range(i + 1, len(cols)):
                r = float(corr.iloc[i, j])
                if abs(r) >= 0.6:
                    strong_pairs.append({"col_a": cols[i], "col_b": cols[j], "pearson_r": round(r, 4)})
        strong_pairs.sort(key=lambda x: abs(x["pearson_r"]), reverse=True)

    # Class / Category Distributions
    distributions: dict[str, list[dict[str, Any]]] = {}
    for col in cat_cols[:8]:
        vc = df[col].fillna("Missing").astype(str).value_counts().head(12)
        distributions[col] = [{"label": str(k), "count": int(v)} for k, v in vc.items()]

    # Recommended Charts based on Column Types
    recommendations: list[dict[str, Any]] = []
    if num_cols:
        recommendations.append({"chart_type": "histogram", "x": num_cols[0], "reason": f"Distribution of numerical feature '{num_cols[0]}'."})
        recommendations.append({"chart_type": "box", "x": num_cols[0], "y": cat_cols[0] if cat_cols else None, "reason": "Detect spread and IQR outliers."})
    if len(num_cols) >= 2:
        recommendations.append({"chart_type": "scatter", "x": num_cols[0], "y": num_cols[1], "color": cat_cols[0] if cat_cols else None, "reason": f"Inspect relationship between '{num_cols[0]}' and '{num_cols[1]}'."})
        recommendations.append({"chart_type": "heatmap", "reason": "Inspect pairwise Pearson correlations across numerical features."})
    if cat_cols:
        recommendations.append({"chart_type": "bar", "x": cat_cols[0], "reason": f"Category counts for '{cat_cols[0]}'."})
        recommendations.append({"chart_type": "donut", "x": cat_cols[0], "reason": f"Proportional share of '{cat_cols[0]}'."})
    if dt_cols and num_cols:
        recommendations.append({"chart_type": "line", "x": dt_cols[0], "y": num_cols[0], "reason": f"Temporal trend of '{num_cols[0]}' over '{dt_cols[0]}'."})

    # Rule-based insights (always available without Ollama)
    insights: list[str] = []
    insights.append(
        f"Dataset contains {profile['shape']['rows']} rows and {profile['shape']['columns']} columns "
        f"(Quality Score: {profile['quality_score']}%)."
    )
    if profile["missing_cells"] > 0:
        insights.append(
            f"Detected {profile['missing_cells']} missing cells ({profile['missing_pct']}% of total values)."
        )
    if profile["duplicate_rows"] > 0:
        insights.append(f"Found {profile['duplicate_rows']} exact duplicate rows.")
    for st in descriptive_stats:
        skew = st.get("skewness")
        if skew is not None and abs(skew) >= 1.0:
            insights.append(
                f"Feature '{st['column']}' exhibits notable skewness ({skew:.2f}); consider RobustScaler or log transform."
            )
    for pair in strong_pairs[:3]:
        direction = "positive" if pair["pearson_r"] > 0 else "negative"
        insights.append(
            f"Strong {direction} linear correlation (r = {pair['pearson_r']}) between '{pair['col_a']}' and '{pair['col_b']}'."
        )
    for out in outlier_summaries:
        if out["iqr_outlier_pct"] >= 5.0:
            insights.append(
                f"Column '{out['column']}' has {out['iqr_outlier_count']} IQR outliers ({out['iqr_outlier_pct']}%)."
            )
    if sampled:
        insights.append(
            f"Sampling applied: correlation and distribution plots use a deterministic random sample of {MAX_EDA_ROWS} rows (out of {len(df)})."
        )

    return sanitize_for_json(
        {
            "shape": profile["shape"],
            "sampling": {"applied": sampled, "sample_rows": len(work), "total_rows": len(df)},
            "profile": profile,
            "descriptive_stats": descriptive_stats,
            "correlation_matrix": corr_matrix,
            "strong_correlations": strong_pairs,
            "distributions": distributions,
            "outlier_summaries": outlier_summaries,
            "recommended_charts": recommendations,
            "insights": insights,
        }
    )


def build_visualization_payload(
    df: pd.DataFrame,
    chart_type: str,
    x: str | None = None,
    y: str | None = None,
    z: str | None = None,
    color: str | None = None,
    size: str | None = None,
    filters: dict[str, Any] | None = None,
    interpolation: str = "linear",
    n_clusters: int = 3,
    reduction_method: str = "pca",
    trained_models_data: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Compute real 2D or 3D Plotly/R3F visualization payload from dataset rows."""
    work = df.copy()
    if filters:
        for col, val in filters.items():
            if col in work.columns and val is not None and str(val) != "":
                work = work[work[col].astype(str) == str(val)]

    total_after_filter = len(work)
    max_pts = MAX_3D_POINTS if "3d" in chart_type or chart_type in ("scatter", "density", "pairwise") else MAX_EDA_ROWS
    work, sampled = _sample_df(work, max_pts)

    num_cols = work.select_dtypes(include=[np.number]).columns.tolist()
    all_cols = list(work.columns)

    x_col = x if x in all_cols else (num_cols[0] if num_cols else all_cols[0])
    y_col = y if y in all_cols else (num_cols[1] if len(num_cols) > 1 else x_col)
    z_col = z if z in all_cols else (num_cols[2] if len(num_cols) > 2 else y_col)

    traces: list[dict[str, Any]] = []
    notes: list[str] = []
    if sampled:
        notes.append(f"Sampled {len(work)} of {total_after_filter} rows for responsive rendering.")

    if chart_type == "histogram":
        vals = pd.to_numeric(work[x_col], errors="coerce").dropna().tolist()
        traces.append({"type": "histogram", "x": vals, "name": x_col, "marker": {"color": "#00D4FF"}})

    elif chart_type in ("bar", "pie", "donut"):
        vc = work[x_col].fillna("Missing").astype(str).value_counts().head(20)
        labels = vc.index.tolist()
        counts = vc.values.tolist()
        if chart_type == "bar":
            traces.append({"type": "bar", "x": labels, "y": counts, "marker": {"color": "#00D4FF"}})
        else:
            traces.append(
                {
                    "type": "pie",
                    "labels": labels,
                    "values": counts,
                    "hole": 0.48 if chart_type == "donut" else 0.0,
                }
            )

    elif chart_type in ("box", "violin"):
        p_type = "box" if chart_type == "box" else "violin"
        if color and color in all_cols:
            for grp, sub in work.groupby(color):
                traces.append(
                    {
                        "type": p_type,
                        "y": pd.to_numeric(sub[x_col], errors="coerce").dropna().tolist(),
                        "name": str(grp),
                        "boxpoints": "outliers" if p_type == "box" else False,
                    }
                )
        else:
            traces.append(
                {
                    "type": p_type,
                    "y": pd.to_numeric(work[x_col], errors="coerce").dropna().tolist(),
                    "name": x_col,
                }
            )

    elif chart_type == "scatter":
        sub = work[[x_col, y_col] + ([color] if color and color in all_cols else [])].dropna()
        traces.append(
            {
                "type": "scatter",
                "mode": "markers",
                "x": sub[x_col].tolist(),
                "y": sub[y_col].tolist(),
                "text": sub[color].astype(str).tolist() if color and color in sub.columns else None,
                "marker": {"size": 7, "color": "#00D4FF", "opacity": 0.8},
                "name": f"{y_col} vs {x_col}",
            }
        )

    elif chart_type == "line":
        sub = work[[x_col, y_col]].dropna().sort_values(by=x_col)
        traces.append(
            {
                "type": "scatter",
                "mode": "lines+markers",
                "x": sub[x_col].tolist(),
                "y": sub[y_col].tolist(),
                "line": {"color": "#00D4FF", "width": 2},
                "name": y_col,
            }
        )

    elif chart_type == "heatmap":
        if len(num_cols) >= 2:
            corr = work[num_cols].corr().fillna(0.0)
            traces.append(
                {
                    "type": "heatmap",
                    "z": corr.values.tolist(),
                    "x": list(corr.columns),
                    "y": list(corr.columns),
                    "colorscale": "Viridis",
                }
            )

    elif chart_type == "density":
        sub = work[[x_col, y_col]].apply(pd.to_numeric, errors="coerce").dropna()
        traces.append(
            {
                "type": "histogram2dcontour",
                "x": sub[x_col].tolist(),
                "y": sub[y_col].tolist(),
                "colorscale": "Portland",
            }
        )

    elif chart_type == "pairwise":
        cols = num_cols[:4]
        if len(cols) >= 2:
            dims = [{"label": c, "values": pd.to_numeric(work[c], errors="coerce").tolist()} for c in cols]
            traces.append({"type": "splom", "dimensions": dims, "marker": {"size": 4, "color": "#00D4FF"}})

    elif chart_type in ("scatter3d", "pointcloud3d", "line3d", "bar3d"):
        cols_needed = [c for c in [x_col, y_col, z_col] if c in all_cols]
        sub = work[list(dict.fromkeys(cols_needed + ([color] if color and color in all_cols else []) + ([size] if size and size in all_cols else [])))].dropna()
        if chart_type == "bar3d":
            # Group into 3D stem bars for clean non-distorting 3D column representation
            grouped = sub.groupby([x_col, y_col], as_index=False)[z_col].mean().head(120)
            traces.append(
                {
                    "type": "scatter3d",
                    "mode": "markers",
                    "x": grouped[x_col].tolist(),
                    "y": grouped[y_col].tolist(),
                    "z": grouped[z_col].tolist(),
                    "marker": {"size": 8, "symbol": "square", "color": grouped[z_col].tolist(), "colorscale": "Viridis"},
                    "name": f"Mean {z_col}",
                }
            )
            notes.append("3D bar view aggregates mean Z over (X, Y) pairs without distorting coordinates.")
        else:
            mode = "lines" if chart_type == "line3d" else "markers"
            pt_size = 3 if chart_type == "pointcloud3d" else 5
            if size and size in sub.columns and pd.api.types.is_numeric_dtype(sub[size]):
                s_vals = pd.to_numeric(sub[size], errors="coerce").fillna(1.0)
                s_min, s_max = s_vals.min(), s_vals.max()
                scaled = 4 + ((s_vals - s_min) / max(s_max - s_min, 1e-9)) * 12
                marker_size: Any = scaled.round(2).tolist()
            else:
                marker_size = pt_size

            marker_color: Any = "#00D4FF"
            if color and color in sub.columns:
                if pd.api.types.is_numeric_dtype(sub[color]):
                    marker_color = sub[color].tolist()
                else:
                    codes, _ = pd.factorize(sub[color].astype(str))
                    marker_color = codes.tolist()

            traces.append(
                {
                    "type": "scatter3d",
                    "mode": mode,
                    "x": sub[x_col].tolist(),
                    "y": sub[y_col].tolist(),
                    "z": sub[z_col].tolist(),
                    "text": sub[color].astype(str).tolist() if color and color in sub.columns else None,
                    "marker": {
                        "size": marker_size,
                        "color": marker_color,
                        "colorscale": "Turbo",
                        "showscale": bool(color),
                    },
                    "name": f"{x_col} / {y_col} / {z_col}",
                }
            )

    elif chart_type == "surface3d":
        sub = work[[x_col, y_col, z_col]].apply(pd.to_numeric, errors="coerce").dropna()
        if len(sub) < 9 or sub[x_col].nunique() < 3 or sub[y_col].nunique() < 3:
            raise ValueError(
                "Surface plot requires at least 3 distinct X and Y numeric values (minimum 9 points)."
            )
        xi = np.linspace(float(sub[x_col].min()), float(sub[x_col].max()), 25)
        yi = np.linspace(float(sub[y_col].min()), float(sub[y_col].max()), 25)
        XI, YI = np.meshgrid(xi, yi)
        method = interpolation if interpolation in ("linear", "nearest", "cubic") else "linear"
        ZI = griddata((sub[x_col].values, sub[y_col].values), sub[z_col].values, (XI, YI), method=method)
        # Fill boundary NaNs with nearest for clean edges while documenting interpolation
        if np.isnan(ZI).any():
            ZI_near = griddata((sub[x_col].values, sub[y_col].values), sub[z_col].values, (XI, YI), method="nearest")
            ZI = np.where(np.isnan(ZI), ZI_near, ZI)
        traces.append({"type": "surface", "x": xi.tolist(), "y": yi.tolist(), "z": ZI.tolist(), "colorscale": "Viridis"})
        notes.append(f"Surface interpolated onto a 25×25 grid using scipy.interpolate.griddata(method='{method}').")

    elif chart_type in ("pca3d", "cluster3d", "dim_reduction3d"):
        if len(num_cols) < 3:
            raise ValueError("3D dimensionality reduction / clustering requires at least 3 numerical columns.")
        sub_num = work[num_cols].apply(pd.to_numeric, errors="coerce").dropna()
        if len(sub_num) < 10:
            raise ValueError("At least 10 complete numeric rows are required for 3D projection.")
        X_scaled = StandardScaler().fit_transform(sub_num.values)

        if chart_type == "dim_reduction3d" and reduction_method == "tsne":
            sub_capped = X_scaled[:600]
            perplexity = min(30, max(5, len(sub_capped) // 4))
            coords = TSNE(n_components=3, perplexity=perplexity, random_state=42).fit_transform(sub_capped)
            axis_labels = ["t-SNE 1", "t-SNE 2", "t-SNE 3"]
            notes.append(f"t-SNE computed on {len(sub_capped)} standardized rows (perplexity={perplexity}).")
        elif chart_type == "dim_reduction3d" and reduction_method == "mds":
            sub_capped = X_scaled[:400]
            coords = MDS(n_components=3, random_state=42, normalized_stress="auto").fit_transform(sub_capped)
            axis_labels = ["MDS 1", "MDS 2", "MDS 3"]
            notes.append(f"MDS computed on {len(sub_capped)} standardized rows.")
        else:
            pca = PCA(n_components=3, random_state=42)
            coords = pca.fit_transform(X_scaled)
            var_pct = [round(v * 100, 1) for v in pca.explained_variance_ratio_]
            axis_labels = [f"PC1 ({var_pct[0]}%)", f"PC2 ({var_pct[1]}%)", f"PC3 ({var_pct[2]}%)"]
            notes.append(f"Total 3-component PCA explained variance: {sum(var_pct):.1f}%.")

        if chart_type == "cluster3d":
            k = max(2, min(8, int(n_clusters)))
            labels = KMeans(n_clusters=k, random_state=42, n_init="auto").fit_predict(X_scaled[: len(coords)])
            sil = float(silhouette_score(X_scaled[: len(coords)], labels))
            notes.append(f"K-Means (k={k}) Silhouette Score: {sil:.3f}.")
            color_vals = [f"Cluster {c}" for c in labels]
            codes = labels.tolist()
        elif color and color in work.columns:
            aligned = work.loc[sub_num.index[: len(coords)], color].astype(str)
            color_vals = aligned.tolist()
            codes, _ = pd.factorize(aligned)
            codes = codes.tolist()
        else:
            color_vals = None
            codes = "#00D4FF"

        traces.append(
            {
                "type": "scatter3d",
                "mode": "markers",
                "x": coords[:, 0].tolist(),
                "y": coords[:, 1].tolist(),
                "z": coords[:, 2].tolist(),
                "text": color_vals,
                "marker": {"size": 5, "color": codes, "colorscale": "Turbo", "showscale": isinstance(codes, list)},
                "name": chart_type.upper(),
            }
        )
        return sanitize_for_json(
            {
                "chart_type": chart_type,
                "traces": traces,
                "axes": {"x": axis_labels[0], "y": axis_labels[1], "z": axis_labels[2]},
                "notes": notes,
                "row_count": len(coords),
            }
        )

    elif chart_type == "feature_network":
        if len(num_cols) < 2:
            raise ValueError("Feature relationship network requires at least 2 numerical columns.")
        corr = work[num_cols].corr().fillna(0.0)
        cols = list(corr.columns)
        nodes = []
        edges = []
        for idx, c in enumerate(cols):
            angle = (2 * np.pi * idx) / len(cols)
            nodes.append({"id": c, "x": float(np.cos(angle) * 2.0), "y": float(np.sin(angle) * 2.0), "z": float(((idx % 3) - 1) * 0.6)})
        for i in range(len(cols)):
            for j in range(i + 1, len(cols)):
                w = float(corr.iloc[i, j])
                if abs(w) >= 0.25:
                    edges.append({"source": cols[i], "target": cols[j], "correlation": round(w, 4)})
        return sanitize_for_json(
            {
                "chart_type": "feature_network",
                "network": {"nodes": nodes, "edges": edges},
                "traces": [],
                "axes": {"x": "X", "y": "Y", "z": "Z"},
                "notes": [f"Showing feature edges with |Pearson r| >= 0.25 across {len(cols)} numerical features."],
                "row_count": len(work),
            }
        )

    elif chart_type == "model_comparison3d":
        models = trained_models_data or []
        if not models:
            raise ValueError("No trained models found yet. Train models in AutoML Studio first.")
        xs, ys, zs, labels = [], [], [], []
        for m in models:
            metrics = m.get("metrics", {})
            primary = metrics.get("f1_weighted") or metrics.get("r2") or metrics.get("silhouette") or 0.0
            secondary = metrics.get("accuracy") or metrics.get("rmse") or metrics.get("davies_bouldin") or 0.0
            xs.append(float(primary))
            ys.append(float(secondary))
            zs.append(float(m.get("training_duration_sec", 0.0)))
            labels.append(m.get("algorithm", "Model"))
        traces.append(
            {
                "type": "scatter3d",
                "mode": "markers+text",
                "x": xs,
                "y": ys,
                "z": zs,
                "text": labels,
                "marker": {"size": 9, "color": xs, "colorscale": "Viridis", "showscale": True},
                "name": "Trained Models",
            }
        )
        return sanitize_for_json(
            {
                "chart_type": "model_comparison3d",
                "traces": traces,
                "axes": {"x": "Primary Score", "y": "Secondary Metric", "z": "Training Time (s)"},
                "notes": ["Plotted from actual held-out evaluation metrics."],
                "row_count": len(models),
            }
        )

    else:
        raise ValueError(f"Unsupported chart_type '{chart_type}'.")

    return sanitize_for_json(
        {
            "chart_type": chart_type,
            "traces": traces,
            "axes": {"x": x_col, "y": y_col, "z": z_col},
            "notes": notes,
            "row_count": len(work),
        }
    )
