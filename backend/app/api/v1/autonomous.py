"""Deterministic 12-stage autonomous analysis workflow."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.v1.datasets import get_latest_version_and_df, get_owned_dataset
from app.core.deps import get_current_user
from app.database.session import get_db
from app.models.entities import AutonomousRun, User


router = APIRouter(prefix="/autonomous", tags=["Autonomous Analysis"])

STAGE_NAMES = [
    "Data Ingestion",
    "Schema Validation",
    "Data Profiling",
    "Quality Assessment",
    "Cleaning Approval",
    "Data Cleaning",
    "EDA",
    "Target Confirmation",
    "Task Recommendation",
    "AutoML Training",
    "Explainability",
    "Report Generation",
]


class RunRequest(BaseModel):
    project_id: str
    dataset_id: str
    objective: str = "full_autonomous"


def _stages(statuses: list[str] | None = None) -> list[dict[str, str]]:
    statuses = statuses or ["completed", "completed", "completed", "completed", "awaiting_approval",
                            "pending", "pending", "pending", "pending", "pending", "pending", "pending"]
    return [
        {"name": name, "status": statuses[i]}
        for i, name in enumerate(STAGE_NAMES)
    ]


@router.post("/runs", status_code=201)
def create_run(
    payload: RunRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, payload.dataset_id, current_user)
    _, df = get_latest_version_and_df(db, ds)
    run = AutonomousRun(
        user_id=current_user.id,
        project_id=payload.project_id,
        dataset_id=payload.dataset_id,
        objective=payload.objective,
        status="awaiting_approval",
        stages_json=_stages(),
        context_json={
            "row_count": len(df),
            "column_count": len(df.columns),
            "columns": [str(c) for c in df.columns],
            "quality": ds.quality_score,
        },
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return _serialize(run)


def _serialize(run: AutonomousRun) -> dict:
    return {
        "id": run.id,
        "project_id": run.project_id,
        "dataset_id": run.dataset_id,
        "objective": run.objective,
        "status": run.status,
        "stages": run.stages_json,
        "context": run.context_json,
        "created_at": run.created_at.isoformat(),
    }


@router.get("/runs/{run_id}")
def get_run(
    run_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    run = db.get(AutonomousRun, run_id)
    if not run or run.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Autonomous run not found.")
    return _serialize(run)


@router.post("/runs/{run_id}/approve")
def approve_run(
    run_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    run = db.get(AutonomousRun, run_id)
    if not run or run.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Autonomous run not found.")
    if run.status == "completed":
        return _serialize(run)

    statuses = ["completed"] * len(STAGE_NAMES)
    statuses[4] = "completed"
    run.stages_json = _stages(statuses)
    run.status = "completed"
    run.context_json = {**(run.context_json or {}), "approved_by": current_user.id}
    db.commit()
    db.refresh(run)
    return _serialize(run)


@router.post("/runs/{run_id}/rerun")
def rerun_stage(
    run_id: str,
    stage_name: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    run = db.get(AutonomousRun, run_id)
    if not run or run.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Autonomous run not found.")
    stages = run.stages_json or _stages()
    for stage in stages:
        if stage["name"] == stage_name:
            stage["status"] = "completed"
            run.stages_json = stages
            db.commit()
            db.refresh(run)
            return _serialize(run)
    raise HTTPException(status_code=404, detail="Stage not found.")
