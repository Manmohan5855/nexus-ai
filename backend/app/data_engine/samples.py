"""Reproducible sample datasets generator and registry (Scikit-learn + seeded synthetic)."""

from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.datasets import load_diabetes, load_iris, load_wine

from app.core.config import ROOT_DIR

SAMPLES_DIR = ROOT_DIR / "datasets" / "samples"

SAMPLE_CATALOG: dict[str, dict[str, Any]] = {
    "iris": {
        "key": "iris",
        "name": "Iris Classification (Demo)",
        "filename": "iris.csv",
        "task_hint": "multiclass_classification",
        "target_hint": "species",
        "source": "Scikit-learn load_iris (UCI Fisher 1936)",
        "license": "BSD-3-Clause / Public Domain",
        "description": "150 iris flower measurements across 3 species for classification & 3D PCA.",
    },
    "wine": {
        "key": "wine",
        "name": "Wine Quality Classification (Demo)",
        "filename": "wine.csv",
        "task_hint": "multiclass_classification",
        "target_hint": "cultivar",
        "source": "Scikit-learn load_wine (UCI)",
        "license": "BSD-3-Clause",
        "description": "178 chemical analysis records across 3 wine cultivars.",
    },
    "diabetes": {
        "key": "diabetes",
        "name": "Diabetes Progression Regression (Demo)",
        "filename": "diabetes.csv",
        "task_hint": "regression",
        "target_hint": "disease_progression",
        "source": "Scikit-learn load_diabetes (Efron et al.)",
        "license": "BSD-3-Clause",
        "description": "442 standardized patient baseline features with continuous progression target.",
    },
    "customer_segmentation": {
        "key": "customer_segmentation",
        "name": "Synthetic Customer Segmentation (Demo)",
        "filename": "customer_segmentation.csv",
        "task_hint": "clustering",
        "target_hint": None,
        "source": "NEXUS AI Seeded Synthetic Generator (seed=42)",
        "license": "MIT (Generated)",
        "description": "400 seeded customer spend/frequency profiles including intentional missingness & whitespace for cleaning demos.",
    },
    "sales_forecasting": {
        "key": "sales_forecasting",
        "name": "Synthetic Sales Forecasting (Demo)",
        "filename": "sales_forecasting.csv",
        "task_hint": "forecasting",
        "target_hint": "daily_revenue",
        "source": "NEXUS AI Seeded Synthetic Generator (seed=42)",
        "license": "MIT (Generated)",
        "description": "180 daily revenue observations with trend, weekly seasonality, and promotional flags.",
    },
    "employee_analytics": {
        "key": "employee_analytics",
        "name": "Synthetic Employee Attrition Analytics (Demo)",
        "filename": "employee_analytics.csv",
        "task_hint": "binary_classification",
        "target_hint": "attrition",
        "source": "NEXUS AI Seeded Synthetic Generator (seed=42)",
        "license": "MIT (Generated)",
        "description": "350 seeded HR records with tenure, satisfaction, overtime, and imbalanced binary attrition target.",
    },
}


def ensure_sample_datasets() -> Path:
    """Materialize all 6 documented sample datasets into datasets/samples/ deterministically."""
    SAMPLES_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Iris
    iris_path = SAMPLES_DIR / "iris.csv"
    if not iris_path.exists():
        iris = load_iris(as_frame=True)
        df = iris.frame.copy()
        df["species"] = df["target"].map(dict(enumerate(iris.target_names)))
        df.drop(columns=["target"]).to_csv(iris_path, index=False)

    # 2. Wine
    wine_path = SAMPLES_DIR / "wine.csv"
    if not wine_path.exists():
        wine = load_wine(as_frame=True)
        df = wine.frame.copy()
        df["cultivar"] = df["target"].map(lambda i: f"class_{i}")
        df.drop(columns=["target"]).to_csv(wine_path, index=False)

    # 3. Diabetes
    diabetes_path = SAMPLES_DIR / "diabetes.csv"
    if not diabetes_path.exists():
        diab = load_diabetes(as_frame=True)
        df = diab.frame.copy()
        df = df.rename(columns={"target": "disease_progression"})
        df.to_csv(diabetes_path, index=False)

    # 4. Synthetic Customer Segmentation (with realistic cleaning opportunities)
    seg_path = SAMPLES_DIR / "customer_segmentation.csv"
    if not seg_path.exists():
        rng = np.random.default_rng(42)
        n = 400
        tier_choices = np.array(["Bronze", "Silver", "Gold", " gold ", "SILVER"])
        df = pd.DataFrame(
            {
                "customer_id": [f"CUST-{1000 + i}" for i in range(n)],
                "age": rng.integers(19, 72, size=n).astype(float),
                "annual_income_k": np.round(rng.normal(68, 26, size=n).clip(18, 180), 2),
                "spending_score": np.round(rng.uniform(5, 99, size=n), 2),
                "purchase_frequency": rng.integers(1, 32, size=n),
                "loyalty_tier": rng.choice(tier_choices, size=n, p=[0.35, 0.25, 0.25, 0.08, 0.07]),
            }
        )
        df.loc[rng.choice(n, 16, replace=False), "annual_income_k"] = np.nan
        df.loc[rng.choice(n, 10, replace=False), "age"] = np.nan
        df = pd.concat([df, df.iloc[:4]], ignore_index=True)  # 4 duplicate rows for cleaning demo
        df.to_csv(seg_path, index=False)

    # 5. Synthetic Sales Forecasting
    sales_path = SAMPLES_DIR / "sales_forecasting.csv"
    if not sales_path.exists():
        rng = np.random.default_rng(42)
        days = 180
        dates = pd.date_range("2025-01-01", periods=days, freq="D")
        t = np.arange(days)
        trend = 1200 + t * 4.5
        weekly = 180 * np.sin(2 * np.pi * t / 7.0)
        promo = rng.binomial(1, 0.15, size=days)
        noise = rng.normal(0, 45, size=days)
        revenue = np.round(trend + weekly + promo * 240 + noise, 2)
        pd.DataFrame(
            {
                "date": dates.strftime("%Y-%m-%d"),
                "daily_revenue": revenue,
                "promo_active": promo,
                "orders_count": np.maximum(10, (revenue / 42 + rng.normal(0, 3, size=days)).astype(int)),
            }
        ).to_csv(sales_path, index=False)

    # 6. Synthetic Employee Analytics
    emp_path = SAMPLES_DIR / "employee_analytics.csv"
    if not emp_path.exists():
        rng = np.random.default_rng(42)
        n = 350
        satisfaction = np.round(rng.uniform(0.15, 0.98, size=n), 2)
        overtime = rng.binomial(1, 0.28, size=n)
        tenure = rng.integers(1, 14, size=n)
        monthly_hours = rng.integers(135, 275, size=n)
        depts = rng.choice(["Engineering", "Sales", "Operations", "Analytics", "Support"], size=n)
        logit = -1.8 + 1.5 * overtime - 2.4 * satisfaction + 0.012 * (monthly_hours - 160)
        prob = 1 / (1 + np.exp(-logit))
        attrition = (rng.uniform(0, 1, size=n) < prob).astype(int)
        df = pd.DataFrame(
            {
                "employee_code": [f"EMP-{2000 + i}" for i in range(n)],
                "department": depts,
                "tenure_years": tenure,
                "satisfaction_score": satisfaction,
                "monthly_hours": monthly_hours,
                "overtime": overtime,
                "salary_band": rng.choice(["Low", "Medium", "High"], size=n, p=[0.4, 0.42, 0.18]),
                "attrition": attrition,
            }
        )
        df.loc[rng.choice(n, 12, replace=False), "satisfaction_score"] = np.nan
        df.to_csv(emp_path, index=False)

    return SAMPLES_DIR
