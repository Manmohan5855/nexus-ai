"""Leakage-free AutoML training, HPO, evaluation, and prediction engine."""

from pathlib import Path
import time
from typing import Any, Callable
import joblib
import numpy as np
import optuna
import pandas as pd
from lightgbm import LGBMClassifier, LGBMRegressor
from sklearn.cluster import AgglomerativeClustering, DBSCAN, KMeans
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    GradientBoostingClassifier,
    GradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Lasso, LinearRegression, LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    davies_bouldin_score,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_recall_curve,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    roc_curve,
    silhouette_score,
)
from sklearn.model_selection import (
    GridSearchCV,
    KFold,
    RandomizedSearchCV,
    StratifiedKFold,
    TimeSeriesSplit,
    cross_val_score,
    train_test_split,
)
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder, OneHotEncoder, StandardScaler
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
from xgboost import XGBClassifier, XGBRegressor

from app.utils.files import sanitize_for_json

optuna.logging.set_verbosity(optuna.logging.WARNING)


ALGORITHMS_BY_TASK: dict[str, list[str]] = {
    "binary_classification": [
        "logistic_regression",
        "decision_tree",
        "random_forest",
        "svm",
        "knn",
        "naive_bayes",
        "gradient_boosting",
        "xgboost",
        "lightgbm",
    ],
    "multiclass_classification": [
        "logistic_regression",
        "decision_tree",
        "random_forest",
        "svm",
        "knn",
        "naive_bayes",
        "gradient_boosting",
        "xgboost",
        "lightgbm",
    ],
    "regression": [
        "linear_regression",
        "ridge",
        "lasso",
        "decision_tree_regressor",
        "random_forest_regressor",
        "gradient_boosting_regressor",
        "xgboost_regressor",
        "lightgbm_regressor",
    ],
    "clustering": ["kmeans", "dbscan", "agglomerative"],
    "forecasting": ["arima", "exponential_smoothing", "lag_regression"],
}


def recommend_task_type(df: pd.DataFrame, target_column: str | None) -> str:
    if not target_column or target_column not in df.columns:
        return "clustering"
    # Check if there is a datetime column suggesting forecasting
    for col in df.columns:
        if col != target_column and ("date" in col.lower() or "time" in col.lower()):
            if pd.api.types.is_numeric_dtype(df[target_column]) and len(df) >= 24:
                return "forecasting"
    s = df[target_column].dropna()
    if pd.api.types.is_numeric_dtype(s):
        nunique = s.nunique()
        if nunique == 2:
            return "binary_classification"
        if nunique <= 12 and (s == s.round()).all():
            return "multiclass_classification"
        return "regression"
    return "binary_classification" if s.nunique() == 2 else "multiclass_classification"


def build_preprocessor(X: pd.DataFrame) -> tuple[ColumnTransformer, dict[str, Any]]:
    num_cols = X.select_dtypes(include=[np.number]).columns.tolist()
    cat_cols = [c for c in X.columns if c not in num_cols]

    num_pipe = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    cat_pipe = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ]
    )

    transformers = []
    if num_cols:
        transformers.append(("num", num_pipe, num_cols))
    if cat_cols:
        transformers.append(("cat", cat_pipe, cat_cols))

    preprocessor = ColumnTransformer(transformers=transformers, remainder="drop")
    schema = {
        "features": [
            {
                "name": col,
                "kind": "numerical" if col in num_cols else "categorical",
                "categories": sorted(X[col].dropna().astype(str).unique().tolist())[:50]
                if col in cat_cols
                else None,
                "default": sanitize_for_json(X[col].median())
                if col in num_cols
                else (str(X[col].mode().iloc[0]) if not X[col].dropna().empty else ""),
            }
            for col in X.columns
        ],
        "numeric_columns": num_cols,
        "categorical_columns": cat_cols,
    }
    return preprocessor, schema


def _get_estimator_and_space(algo: str, seed: int, imbalanced: bool = False):
    cw = "balanced" if imbalanced else None
    if algo == "logistic_regression":
        return LogisticRegression(max_iter=1000, random_state=seed, class_weight=cw), {"model__C": [0.1, 1.0, 10.0]}
    if algo == "decision_tree":
        return DecisionTreeClassifier(random_state=seed, class_weight=cw), {"model__max_depth": [3, 6, 12, None]}
    if algo == "random_forest":
        return RandomForestClassifier(n_estimators=100, random_state=seed, class_weight=cw), {
            "model__n_estimators": [60, 120],
            "model__max_depth": [5, 10, None],
        }
    if algo == "svm":
        return SVC(probability=True, random_state=seed, class_weight=cw), {"model__C": [0.5, 1.0, 5.0]}
    if algo == "knn":
        return KNeighborsClassifier(), {"model__n_neighbors": [3, 5, 9]}
    if algo == "naive_bayes":
        return GaussianNB(), {}
    if algo == "gradient_boosting":
        return GradientBoostingClassifier(random_state=seed), {"model__n_estimators": [60, 120], "model__learning_rate": [0.05, 0.1]}
    if algo == "xgboost":
        return XGBClassifier(n_estimators=100, random_state=seed, eval_metric="logloss"), {
            "model__max_depth": [3, 5],
            "model__learning_rate": [0.05, 0.1],
        }
    if algo == "lightgbm":
        return LGBMClassifier(n_estimators=100, random_state=seed, verbose=-1), {
            "model__num_leaves": [15, 31],
            "model__learning_rate": [0.05, 0.1],
        }

    if algo == "linear_regression":
        return LinearRegression(), {}
    if algo == "ridge":
        return Ridge(random_state=seed), {"model__alpha": [0.1, 1.0, 10.0]}
    if algo == "lasso":
        return Lasso(random_state=seed, max_iter=3000), {"model__alpha": [0.01, 0.1, 1.0]}
    if algo == "decision_tree_regressor":
        return DecisionTreeRegressor(random_state=seed), {"model__max_depth": [3, 6, 12, None]}
    if algo == "random_forest_regressor":
        return RandomForestRegressor(n_estimators=100, random_state=seed), {
            "model__n_estimators": [60, 120],
            "model__max_depth": [5, 10, None],
        }
    if algo == "gradient_boosting_regressor":
        return GradientBoostingRegressor(random_state=seed), {
            "model__n_estimators": [60, 120],
            "model__learning_rate": [0.05, 0.1],
        }
    if algo == "xgboost_regressor":
        return XGBRegressor(n_estimators=100, random_state=seed), {
            "model__max_depth": [3, 5],
            "model__learning_rate": [0.05, 0.1],
        }
    if algo == "lightgbm_regressor":
        return LGBMRegressor(n_estimators=100, random_state=seed, verbose=-1), {
            "model__num_leaves": [15, 31],
            "model__learning_rate": [0.05, 0.1],
        }
    raise ValueError(f"Unsupported supervised algorithm: {algo}")


def _scoring_key(task_type: str, metric: str | None) -> tuple[str, str, bool]:
    """Return (sklearn_scoring, metric_key, higher_is_better)."""
    if task_type in ("binary_classification", "multiclass_classification"):
        mapping = {
            "accuracy": ("accuracy", "accuracy", True),
            "precision": ("precision_weighted", "precision_weighted", True),
            "recall": ("recall_weighted", "recall_weighted", True),
            "f1": ("f1_weighted", "f1_weighted", True),
            "roc_auc": ("roc_auc" if task_type == "binary_classification" else "roc_auc_ovr_weighted", "roc_auc", True),
        }
        return mapping.get(metric or "f1", ("f1_weighted", "f1_weighted", True))
    if task_type == "regression":
        mapping = {
            "r2": ("r2", "r2", True),
            "mae": ("neg_mean_absolute_error", "mae", False),
            "rmse": ("neg_root_mean_squared_error", "rmse", False),
        }
        return mapping.get(metric or "r2", ("r2", "r2", True))
    if task_type == "clustering":
        return ("silhouette", "silhouette", True)
    return ("rmse", "rmse", False)


def train_and_evaluate_suite(
    df: pd.DataFrame,
    *,
    task_type: str,
    target_column: str | None,
    feature_columns: list[str] | None,
    algorithms: list[str],
    test_size: float,
    cv_folds: int,
    random_seed: int,
    search_budget: str,  # fast | balanced | advanced
    metric: str | None,
    artifact_dir: Path,
    progress_cb: Callable[[str, float, list[str], list[dict[str, str]]], None] | None = None,
    is_cancelled_cb: Callable[[], bool] | None = None,
    max_hpo_iter: int = 12,
) -> list[dict[str, Any]]:
    """Train requested algorithms without data leakage and save trusted joblib artifacts."""
    artifact_dir.mkdir(parents=True, exist_ok=True)
    completed: list[str] = []
    failed: list[dict[str, str]] = []
    results: list[dict[str, Any]] = []

    if task_type == "clustering":
        feats = [c for c in (feature_columns or df.columns.tolist()) if c in df.columns]
        X = df[feats].copy()
        preprocessor, feature_schema = build_preprocessor(X)
        X_proc = preprocessor.fit_transform(X)

        for idx, algo in enumerate(algorithms):
            if is_cancelled_cb and is_cancelled_cb():
                break
            if progress_cb:
                progress_cb(algo, round((idx / max(len(algorithms), 1)) * 100, 1), completed, failed)
            t0 = time.perf_counter()
            try:
                if algo == "kmeans":
                    est = KMeans(n_clusters=3, random_state=random_seed, n_init="auto")
                elif algo == "dbscan":
                    est = DBSCAN(eps=0.8, min_samples=5)
                else:
                    est = AgglomerativeClustering(n_clusters=3)

                pipe = Pipeline([("prep", preprocessor), ("model", est)])
                labels = est.fit_predict(X_proc)
                unique_labels = set(labels) - {-1}
                sil = float(silhouette_score(X_proc, labels)) if len(unique_labels) >= 2 else -1.0
                db_idx = float(davies_bouldin_score(X_proc, labels)) if len(unique_labels) >= 2 else 999.0
                vc = pd.Series(labels).value_counts().sort_index()
                dist = [{"cluster": str(k), "count": int(v)} for k, v in vc.items()]
                duration = round(time.perf_counter() - t0, 3)

                art_path = artifact_dir / f"{algo}_{random_seed}.joblib"
                joblib.dump(
                    {
                        "pipeline": pipe,
                        "task_type": task_type,
                        "target_column": None,
                        "feature_schema": feature_schema,
                        "label_encoder": None,
                    },
                    art_path,
                )
                results.append(
                    sanitize_for_json(
                        {
                            "algorithm": algo,
                            "task_type": task_type,
                            "target_column": None,
                            "artifact_path": str(art_path),
                            "feature_schema": feature_schema,
                            "hyperparams": est.get_params(),
                            "training_duration_sec": duration,
                            "cv_metrics": {"silhouette": sil},
                            "test_metrics": {"silhouette": sil, "davies_bouldin": db_idx},
                            "charts": {"cluster_distribution": dist},
                            "selection_score": sil,
                        }
                    )
                )
                completed.append(algo)
            except Exception as exc:
                failed.append({"algorithm": algo, "error": str(exc)})

        if results:
            best_idx = max(range(len(results)), key=lambda i: results[i]["selection_score"])
            results[best_idx]["is_recommended"] = True
        return results

    if task_type == "forecasting":
        if not target_column or target_column not in df.columns:
            raise ValueError("Target column is required for forecasting.")
        series = pd.to_numeric(df[target_column], errors="coerce").dropna().reset_index(drop=True)
        if len(series) < 20:
            raise ValueError("Forecasting requires at least 20 numeric observations.")

        split_idx = max(12, int(len(series) * (1 - test_size)))
        train_s, test_s = series.iloc[:split_idx], series.iloc[split_idx:]
        if len(test_s) < 3:
            train_s, test_s = series.iloc[:-5], series.iloc[-5:]

        tscv = TimeSeriesSplit(n_splits=min(3, max(2, len(train_s) // 10)))

        for idx, algo in enumerate(algorithms):
            if is_cancelled_cb and is_cancelled_cb():
                break
            if progress_cb:
                progress_cb(algo, round((idx / max(len(algorithms), 1)) * 100, 1), completed, failed)
            t0 = time.perf_counter()
            try:
                cv_rmses = []
                for tr_i, val_i in tscv.split(train_s):
                    tr_fold, val_fold = train_s.iloc[tr_i], train_s.iloc[val_i]
                    if algo == "arima":
                        from statsmodels.tsa.arima.model import ARIMA
                        fit = ARIMA(tr_fold, order=(2, 1, 1)).fit()
                        pred_val = fit.forecast(steps=len(val_fold))
                    elif algo == "exponential_smoothing":
                        from statsmodels.tsa.holtwinters import ExponentialSmoothing
                        fit = ExponentialSmoothing(tr_fold, trend="add", damped_trend=True).fit()
                        pred_val = fit.forecast(steps=len(val_fold))
                    else:
                        # Lag-based ML regression (lag 1, 2, 3)
                        lags = pd.DataFrame({f"lag_{k}": tr_fold.shift(k) for k in (1, 2, 3)}).dropna()
                        y_lag = tr_fold.loc[lags.index]
                        reg = Ridge(random_state=random_seed).fit(lags, y_lag)
                        hist = list(tr_fold.iloc[-3:].values)
                        preds = []
                        for _ in range(len(val_fold)):
                            x_row = np.array([[hist[-1], hist[-2], hist[-3]]])
                            nxt = float(reg.predict(x_row)[0])
                            preds.append(nxt)
                            hist.append(nxt)
                        pred_val = np.array(preds)
                    cv_rmses.append(float(np.sqrt(mean_squared_error(val_fold, pred_val))))

                cv_rmse = float(np.mean(cv_rmses))

                # Fit final on train_s and evaluate on held-out chronological test_s
                if algo == "arima":
                    from statsmodels.tsa.arima.model import ARIMA
                    final_model = ARIMA(train_s, order=(2, 1, 1)).fit()
                    test_pred = np.asarray(final_model.forecast(steps=len(test_s)))
                elif algo == "exponential_smoothing":
                    from statsmodels.tsa.holtwinters import ExponentialSmoothing
                    final_model = ExponentialSmoothing(train_s, trend="add", damped_trend=True).fit()
                    test_pred = np.asarray(final_model.forecast(steps=len(test_s)))
                else:
                    lags = pd.DataFrame({f"lag_{k}": train_s.shift(k) for k in (1, 2, 3)}).dropna()
                    y_lag = train_s.loc[lags.index]
                    final_model = Ridge(random_state=random_seed).fit(lags, y_lag)
                    hist = list(train_s.iloc[-3:].values)
                    preds = []
                    for _ in range(len(test_s)):
                        x_row = np.array([[hist[-1], hist[-2], hist[-3]]])
                        nxt = float(final_model.predict(x_row)[0])
                        preds.append(nxt)
                        hist.append(nxt)
                    test_pred = np.array(preds)

                mae = float(mean_absolute_error(test_s, test_pred))
                rmse = float(np.sqrt(mean_squared_error(test_s, test_pred)))
                mape = (
                    float(np.mean(np.abs((test_s.values - test_pred) / test_s.values)) * 100)
                    if (test_s.values != 0).all()
                    else None
                )
                duration = round(time.perf_counter() - t0, 3)

                art_path = artifact_dir / f"{algo}_{random_seed}.joblib"
                joblib.dump(
                    {
                        "pipeline": final_model,
                        "task_type": task_type,
                        "target_column": target_column,
                        "last_values": train_s.iloc[-3:].tolist(),
                        "series_tail": series.iloc[-10:].tolist(),
                        "feature_schema": {
                            "features": [
                                {"name": "horizon_steps", "kind": "numerical", "default": 5}
                            ]
                        },
                    },
                    art_path,
                )

                results.append(
                    sanitize_for_json(
                        {
                            "algorithm": algo,
                            "task_type": task_type,
                            "target_column": target_column,
                            "artifact_path": str(art_path),
                            "feature_schema": {
                                "features": [{"name": "horizon_steps", "kind": "numerical", "default": 5}]
                            },
                            "hyperparams": {"split": "chronological"},
                            "training_duration_sec": duration,
                            "cv_metrics": {"rmse": cv_rmse},
                            "test_metrics": {"mae": mae, "rmse": rmse, "mape": mape},
                            "charts": {
                                "actual_vs_forecast": {
                                    "index": list(range(len(test_s))),
                                    "actual": test_s.tolist(),
                                    "forecast": test_pred.tolist(),
                                }
                            },
                            "selection_score": -cv_rmse,
                        }
                    )
                )
                completed.append(algo)
            except Exception as exc:
                failed.append({"algorithm": algo, "error": str(exc)})

        if results:
            best_idx = max(range(len(results)), key=lambda i: results[i]["selection_score"])
            results[best_idx]["is_recommended"] = True
        return results

    # Supervised Classification or Regression
    if not target_column or target_column not in df.columns:
        raise ValueError("Target column is required for supervised learning.")

    work = df.dropna(subset=[target_column]).copy()
    feats = [c for c in (feature_columns or [c for c in work.columns if c != target_column]) if c in work.columns and c != target_column]
    if not feats:
        raise ValueError("Select at least one feature column.")

    X = work[feats]
    y_raw = work[target_column]

    label_encoder: LabelEncoder | None = None
    is_clf = task_type in ("binary_classification", "multiclass_classification")
    imbalanced = False

    if is_clf:
        label_encoder = LabelEncoder()
        y = label_encoder.fit_transform(y_raw.astype(str))
        counts = pd.Series(y).value_counts()
        min_count = int(counts.min())
        if len(counts) < 2:
            raise ValueError("Classification target must contain at least 2 distinct classes.")
        if counts.min() / max(counts.max(), 1) < 0.35:
            imbalanced = True
        stratify_arg = y if min_count >= 2 else None
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=test_size, random_state=random_seed, stratify=stratify_arg
        )
        n_splits = min(cv_folds, max(2, int(pd.Series(y_train).value_counts().min())))
        cv = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=random_seed)
    else:
        y = pd.to_numeric(y_raw, errors="coerce")
        valid_mask = y.notna()
        X, y = X.loc[valid_mask], y.loc[valid_mask].to_numpy(dtype=float)
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=test_size, random_state=random_seed
        )
        cv = KFold(n_splits=min(cv_folds, max(2, len(X_train) // 5)), shuffle=True, random_state=random_seed)

    scoring, metric_key, higher_is_better = _scoring_key(task_type, metric)

    for idx, algo in enumerate(algorithms):
        if is_cancelled_cb and is_cancelled_cb():
            break
        if progress_cb:
            progress_cb(algo, round((idx / max(len(algorithms), 1)) * 100, 1), completed, failed)

        t0 = time.perf_counter()
        try:
            preprocessor, feature_schema = build_preprocessor(X_train)
            est, param_grid = _get_estimator_and_space(algo, random_seed, imbalanced=imbalanced)
            pipe = Pipeline([("prep", preprocessor), ("model", est)])

            hpo_trials: list[dict[str, Any]] = []
            best_params: dict[str, Any] = {}

            if search_budget == "fast" or not param_grid:
                scores = cross_val_score(pipe, X_train, y_train, cv=cv, scoring=scoring)
                cv_score = float(np.mean(scores))
                pipe.fit(X_train, y_train)
            elif search_budget == "balanced":
                search = RandomizedSearchCV(
                    pipe,
                    param_distributions=param_grid,
                    n_iter=min(max_hpo_iter, 6),
                    cv=cv,
                    scoring=scoring,
                    random_state=random_seed,
                    n_jobs=1,
                )
                search.fit(X_train, y_train)
                pipe = search.best_estimator_
                best_params = search.best_params_
                cv_score = float(search.best_score_)
                for p, sc in zip(search.cv_results_["params"], search.cv_results_["mean_test_score"]):
                    hpo_trials.append({"params": p, "score": float(sc)})
            else:
                # Advanced: GridSearchCV (bounded) or Optuna when grid > 6
                grid_size = 1
                for vals in param_grid.values():
                    grid_size *= len(vals)
                if grid_size <= max_hpo_iter:
                    search = GridSearchCV(pipe, param_grid=param_grid, cv=cv, scoring=scoring, n_jobs=1)
                    search.fit(X_train, y_train)
                    pipe = search.best_estimator_
                    best_params = search.best_params_
                    cv_score = float(search.best_score_)
                    for p, sc in zip(search.cv_results_["params"], search.cv_results_["mean_test_score"]):
                        hpo_trials.append({"params": p, "score": float(sc)})
                else:
                    def objective(trial: optuna.Trial) -> float:
                        chosen = {k: trial.suggest_categorical(k, v) for k, v in param_grid.items()}
                        p_copy = Pipeline([("prep", build_preprocessor(X_train)[0]), ("model", _get_estimator_and_space(algo, random_seed, imbalanced)[0])])
                        p_copy.set_params(**chosen)
                        return float(np.mean(cross_val_score(p_copy, X_train, y_train, cv=cv, scoring=scoring)))

                    study = optuna.create_study(direction="maximize", sampler=optuna.samplers.TPESampler(seed=random_seed))
                    study.optimize(objective, n_trials=min(max_hpo_iter, 10))
                    best_params = study.best_params
                    pipe.set_params(**best_params)
                    pipe.fit(X_train, y_train)
                    cv_score = float(study.best_value)
                    hpo_trials = [{"params": t.params, "score": float(t.value)} for t in study.trials if t.value is not None]

            # Evaluate strictly on held-out test set AFTER fitting & selection
            y_pred = pipe.predict(X_test)
            charts: dict[str, Any] = {}

            if is_clf:
                acc = float(accuracy_score(y_test, y_pred))
                prec = float(precision_score(y_test, y_pred, average="weighted", zero_division=0))
                rec = float(recall_score(y_test, y_pred, average="weighted", zero_division=0))
                f1 = float(f1_score(y_test, y_pred, average="weighted", zero_division=0))
                cm = confusion_matrix(y_test, y_pred).tolist()
                roc_auc = None
                if hasattr(pipe, "predict_proba"):
                    probs = pipe.predict_proba(X_test)
                    if probs.shape[1] == 2:
                        roc_auc = float(roc_auc_score(y_test, probs[:, 1]))
                        fpr, tpr, _ = roc_curve(y_test, probs[:, 1])
                        pr_p, pr_r, _ = precision_recall_curve(y_test, probs[:, 1])
                        charts["roc_curve"] = {"fpr": fpr.tolist()[:60], "tpr": tpr.tolist()[:60]}
                        charts["pr_curve"] = {"precision": pr_p.tolist()[:60], "recall": pr_r.tolist()[:60]}
                    else:
                        try:
                            roc_auc = float(roc_auc_score(y_test, probs, multi_class="ovr", average="weighted"))
                        except Exception:
                            roc_auc = None
                charts["confusion_matrix"] = {
                    "matrix": cm,
                    "labels": label_encoder.classes_.tolist() if label_encoder else [],
                }
                test_metrics = {
                    "accuracy": acc,
                    "precision_weighted": prec,
                    "recall_weighted": rec,
                    "f1_weighted": f1,
                    "roc_auc": roc_auc,
                }
            else:
                mae = float(mean_absolute_error(y_test, y_pred))
                mse = float(mean_squared_error(y_test, y_pred))
                rmse = float(np.sqrt(mse))
                r2 = float(r2_score(y_test, y_pred))
                test_metrics = {"mae": mae, "mse": mse, "rmse": rmse, "r2": r2}
                charts["actual_vs_predicted"] = {
                    "actual": y_test.tolist()[:120],
                    "predicted": y_pred.tolist()[:120],
                    "residuals": (y_test - y_pred).tolist()[:120],
                }

            duration = round(time.perf_counter() - t0, 3)
            art_path = artifact_dir / f"{algo}_{random_seed}.joblib"
            joblib.dump(
                {
                    "pipeline": pipe,
                    "task_type": task_type,
                    "target_column": target_column,
                    "feature_schema": feature_schema,
                    "label_encoder": label_encoder,
                    "X_background": X_train.head(100),
                },
                art_path,
            )

            cv_display = abs(cv_score) if not higher_is_better else cv_score
            results.append(
                sanitize_for_json(
                    {
                        "algorithm": algo,
                        "task_type": task_type,
                        "target_column": target_column,
                        "artifact_path": str(art_path),
                        "feature_schema": feature_schema,
                        "hyperparams": best_params or {"default": True},
                        "hpo_trials": hpo_trials,
                        "training_duration_sec": duration,
                        "cv_metrics": {metric_key: cv_display},
                        "test_metrics": test_metrics,
                        "charts": charts,
                        "selection_score": cv_score,  # Strictly CV validation score (never test set!)
                    }
                )
            )
            completed.append(algo)
        except Exception as exc:
            failed.append({"algorithm": algo, "error": str(exc)})

    if results:
        best_idx = max(range(len(results)), key=lambda i: results[i]["selection_score"])
        results[best_idx]["is_recommended"] = True
    return results
