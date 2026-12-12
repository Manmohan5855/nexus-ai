"""Dashboard summary, activity history, and user settings endpoints."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.database.session import get_db
from app.models.entities import (
    ActivityLog,
    Dataset,
    ModelMetric,
    Project,
    Report,
    TrainedModel,
    TrainingJob,
    User,
    UserSetting,
)
from app.schemas.projects import ActivityLogResponse, UserSettingResponse, UserSettingUpdateRequest

router = APIRouter(tags=["Workspace"])


@router.get("/dashboard/summary")
def dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return real user-specific workspace metrics (never fabricated)."""
    total_datasets = db.scalar(
        select(func.count(Dataset.id)).where(Dataset.user_id == current_user.id)
    ) or 0
    records_analyzed = db.scalar(
        select(func.coalesce(func.sum(Dataset.row_count), 0)).where(Dataset.user_id == current_user.id)
    ) or 0
    trained_models_count = db.scalar(
        select(func.count(TrainedModel.id)).where(TrainedModel.user_id == current_user.id)
    ) or 0
    generated_reports = db.scalar(
        select(func.count(Report.id)).where(Report.user_id == current_user.id)
    ) or 0

    recent_projects = db.scalars(
        select(Project)
        .where(Project.user_id == current_user.id, Project.is_archived.is_(False))
        .order_by(Project.updated_at.desc())
        .limit(5)
    ).all()

    quality_scores = [
        {"id": d.id, "name": d.name, "quality_score": d.quality_score, "row_count": d.row_count}
        for d in db.scalars(
            select(Dataset)
            .where(Dataset.user_id == current_user.id)
            .order_by(Dataset.updated_at.desc())
            .limit(6)
        ).all()
    ]

    running_jobs = [
        {
            "id": j.id,
            "task_type": j.task_type,
            "status": j.status,
            "current_algorithm": j.current_algorithm,
            "progress_pct": j.progress_pct,
        }
        for j in db.scalars(
            select(TrainingJob)
            .where(
                TrainingJob.user_id == current_user.id,
                TrainingJob.status.in_(["queued", "running"]),
            )
            .order_by(TrainingJob.created_at.desc())
            .limit(5)
        ).all()
    ]

    recent_activities = [
        {
            "id": a.id,
            "action": a.action,
            "resource_type": a.resource_type,
            "resource_id": a.resource_id,
            "created_at": a.created_at.isoformat(),
        }
        for a in db.scalars(
            select(ActivityLog)
            .where(ActivityLog.user_id == current_user.id)
            .order_by(ActivityLog.created_at.desc())
            .limit(8)
        ).all()
    ]

    model_summaries = []
    models = db.scalars(
        select(TrainedModel)
        .where(TrainedModel.user_id == current_user.id)
        .order_by(TrainedModel.created_at.desc())
        .limit(5)
    ).all()
    for m in models:
        test_metric = db.scalar(
            select(ModelMetric).where(ModelMetric.model_id == m.id, ModelMetric.split_name == "test")
        )
        model_summaries.append(
            {
                "id": m.id,
                "algorithm": m.algorithm,
                "task_type": m.task_type,
                "target_column": m.target_column,
                "is_recommended": m.is_recommended,
                "metrics": test_metric.metrics_json if test_metric else {},
            }
        )

    return {
        "total_datasets": total_datasets,
        "records_analyzed": int(records_analyzed),
        "trained_models": trained_models_count,
        "generated_reports": generated_reports,
        "recent_projects": [
            {
                "id": p.id,
                "name": p.name,
                "description": p.description,
                "updated_at": p.updated_at.isoformat(),
            }
            for p in recent_projects
        ],
        "dataset_quality_scores": quality_scores,
        "running_jobs": running_jobs,
        "recent_activities": recent_activities,
        "model_summaries": model_summaries,
    }


@router.get("/activity", response_model=list[ActivityLogResponse])
def list_activity(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(ActivityLog)
        .where(ActivityLog.user_id == current_user.id)
        .order_by(ActivityLog.created_at.desc())
        .limit(limit)
    ).all()
    return rows


@router.get("/settings", response_model=UserSettingResponse)
def get_user_settings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    setting = db.scalar(select(UserSetting).where(UserSetting.user_id == current_user.id))
    if not setting:
        setting = UserSetting(user_id=current_user.id)
        db.add(setting)
        db.commit()
        db.refresh(setting)
    return setting


@router.patch("/settings", response_model=UserSettingResponse)
def update_user_settings(
    payload: UserSettingUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    setting = db.scalar(select(UserSetting).where(UserSetting.user_id == current_user.id))
    if not setting:
        setting = UserSetting(user_id=current_user.id)
        db.add(setting)
    if payload.theme is not None:
        setting.theme = payload.theme
    if payload.reduced_motion is not None:
        setting.reduced_motion = payload.reduced_motion
    if payload.preferred_ollama_model is not None:
        setting.preferred_ollama_model = payload.preferred_ollama_model
    if payload.preferences_json is not None:
        setting.preferences_json = payload.preferences_json
    db.commit()
    db.refresh(setting)
    return setting
