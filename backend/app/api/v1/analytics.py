"""Automated EDA, correlation, statistics, and 2D/3D visualization endpoints."""

from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.datasets import get_latest_version_and_df, get_owned_dataset
from app.core.deps import get_current_user
from app.data_engine.eda import build_visualization_payload, compute_eda_report
from app.database.session import get_db
from app.models.entities import AnalysisResult, ModelMetric, TrainedModel, User
from app.services.activity_service import log_activity

router = APIRouter(prefix="/analytics", tags=["Analytics"])


class DatasetAnalyticsRequest(BaseModel):
    dataset_id: str


class VisualizationRequest(BaseModel):
    dataset_id: str
    chart_type: str = Field(min_length=2, max_length=48)
    x: str | None = None
    y: str | None = None
    z: str | None = None
    color: str | None = None
    size: str | None = None
    filters: dict[str, Any] | None = None
    interpolation: str = "linear"
    n_clusters: int = Field(default=3, ge=2, le=8)
    reduction_method: str = "pca"


@router.post("/eda")
def run_eda(
    payload: DatasetAnalyticsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, payload.dataset_id, current_user)
    version, df = get_latest_version_and_df(db, ds)
    report = compute_eda_report(df)

    result = AnalysisResult(
        user_id=current_user.id,
        project_id=ds.project_id,
        dataset_id=ds.id,
        version_id=version.id if version else None,
        analysis_type="eda",
        summary_json=report,
        insights_json=report["insights"],
    )
    db.add(result)
    log_activity(
        db,
        user_id=current_user.id,
        project_id=ds.project_id,
        action="eda_computed",
        resource_type="dataset",
        resource_id=ds.id,
    )
    db.commit()
    return report


@router.post("/correlation")
def run_correlation(
    payload: DatasetAnalyticsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, payload.dataset_id, current_user)
    _, df = get_latest_version_and_df(db, ds)
    report = compute_eda_report(df)
    return {
        "correlation_matrix": report["correlation_matrix"],
        "strong_correlations": report["strong_correlations"],
        "sampling": report["sampling"],
    }


@router.post("/statistics")
def run_statistics(
    payload: DatasetAnalyticsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, payload.dataset_id, current_user)
    _, df = get_latest_version_and_df(db, ds)
    report = compute_eda_report(df)
    return {
        "shape": report["shape"],
        "descriptive_stats": report["descriptive_stats"],
        "outlier_summaries": report["outlier_summaries"],
        "distributions": report["distributions"],
        "insights": report["insights"],
    }


@router.post("/visualization")
def generate_visualization(
    payload: VisualizationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, payload.dataset_id, current_user)
    _, df = get_latest_version_and_df(db, ds)

    trained_models_data: list[dict[str, Any]] = []
    if payload.chart_type == "model_comparison3d":
        models = db.scalars(
            select(TrainedModel)
            .where(TrainedModel.user_id == current_user.id, TrainedModel.project_id == ds.project_id)
            .order_by(TrainedModel.created_at.desc())
        ).all()
        for m in models:
            metric = db.scalar(
                select(ModelMetric).where(ModelMetric.model_id == m.id, ModelMetric.split_name == "test")
            )
            trained_models_data.append(
                {
                    "algorithm": m.algorithm,
                    "training_duration_sec": m.training_duration_sec,
                    "metrics": metric.metrics_json if metric else {},
                }
            )

    try:
        return build_visualization_payload(
            df=df,
            chart_type=payload.chart_type,
            x=payload.x,
            y=payload.y,
            z=payload.z,
            color=payload.color,
            size=payload.size,
            filters=payload.filters,
            interpolation=payload.interpolation,
            n_clusters=payload.n_clusters,
            reduction_method=payload.reduction_method,
            trained_models_data=trained_models_data,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
