"""Machine Learning, AutoML jobs, model comparison, explainability, and prediction endpoints."""

import asyncio
from pathlib import Path
import uuid

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.responses import FileResponse
import jwt
import pandas as pd
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.datasets import get_latest_version_and_df, get_owned_dataset
from app.core.config import get_settings
from app.core.deps import get_current_user
from app.core.security import decode_token
from app.database.session import get_db
from app.ml_engine.explainer import explain_trained_model
from app.ml_engine.predictor import (
    load_trusted_bundle,
    predict_batch_dataframe,
    predict_single_record,
)
from app.ml_engine.trainer import ALGORITHMS_BY_TASK, recommend_task_type
from app.models.entities import ModelMetric, Prediction, TrainedModel, TrainingJob, User
from app.services.activity_service import log_activity
from app.utils.files import ensure_within_base, sanitize_filename, sanitize_for_json
from app.workers.job_manager import job_manager

router = APIRouter(prefix="/ml", tags=["Machine Learning"])


class RecommendTaskRequest(BaseModel):
    dataset_id: str
    target_column: str | None = None


class TrainRequest(BaseModel):
    dataset_id: str
    task_type: str = Field(
        pattern="^(binary_classification|multiclass_classification|regression|clustering|forecasting)$"
    )
    target_column: str | None = None
    selected_features: list[str] | None = None
    algorithms: list[str] = Field(min_length=1, max_length=10)
    test_size: float = Field(default=0.2, ge=0.1, le=0.4)
    cv_folds: int = Field(default=5, ge=2, le=10)
    random_seed: int = Field(default=42, ge=0, le=999999)
    metric: str | None = None
    search_budget: str = Field(default="fast", pattern="^(fast|balanced|advanced)$")


class SinglePredictRequest(BaseModel):
    model_id: str
    features: dict[str, object]


@router.post("/recommend-task")
def recommend_ml_task(
    payload: RecommendTaskRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, payload.dataset_id, current_user)
    _, df = get_latest_version_and_df(db, ds)
    recommended = recommend_task_type(df, payload.target_column)
    return {
        "recommended_task_type": recommended,
        "available_algorithms": ALGORITHMS_BY_TASK,
        "columns": [str(c) for c in df.columns],
    }


@router.post("/train", status_code=status.HTTP_202_ACCEPTED)
async def start_training_job(
    payload: TrainRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, payload.dataset_id, current_user)
    version, _ = get_latest_version_and_df(db, ds)

    allowed = set(ALGORITHMS_BY_TASK[payload.task_type])
    invalid = [a for a in payload.algorithms if a not in allowed]
    if invalid:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid algorithms for {payload.task_type}: {', '.join(invalid)}",
        )

    if payload.task_type != "clustering" and not payload.target_column:
        raise HTTPException(status_code=400, detail="target_column is required for this task.")

    job = TrainingJob(
        user_id=current_user.id,
        project_id=ds.project_id,
        dataset_id=ds.id,
        version_id=version.id if version else None,
        task_type=payload.task_type,
        target_column=payload.target_column,
        status="queued",
        config_json={
            "selected_features": payload.selected_features,
            "algorithms": payload.algorithms,
            "test_size": payload.test_size,
            "cv_folds": payload.cv_folds,
            "random_seed": payload.random_seed,
            "metric": payload.metric,
            "search_budget": payload.search_budget,
            "completed_models": [],
            "failed_models": [],
        },
    )
    db.add(job)
    db.flush()
    log_activity(
        db,
        user_id=current_user.id,
        project_id=ds.project_id,
        action="automl_job_started",
        resource_type="training_job",
        resource_id=job.id,
        details={"task_type": payload.task_type, "algorithms": payload.algorithms},
    )
    db.commit()

    loop = asyncio.get_running_loop()
    job_manager.submit_job(job.id, loop)

    return {"job_id": job.id, "status": job.status}


@router.get("/jobs/{job_id}")
def get_training_job(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = db.get(TrainingJob, job_id)
    if not job or job.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Training job not found.")

    models = db.scalars(select(TrainedModel).where(TrainedModel.job_id == job.id)).all()
    cfg = job.config_json or {}
    return sanitize_for_json(
        {
            "id": job.id,
            "dataset_id": job.dataset_id,
            "project_id": job.project_id,
            "task_type": job.task_type,
            "target_column": job.target_column,
            "status": job.status,
            "current_algorithm": job.current_algorithm,
            "progress_pct": job.progress_pct,
            "elapsed_seconds": job.elapsed_seconds,
            "error_message": job.error_message,
            "completed_models": cfg.get("completed_models", []),
            "failed_models": cfg.get("failed_models", []),
            "model_ids": [m.id for m in models],
            "created_at": job.created_at.isoformat(),
        }
    )


@router.post("/jobs/{job_id}/cancel")
def cancel_training_job(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = db.get(TrainingJob, job_id)
    if not job or job.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Training job not found.")
    if job.status in ("completed", "failed", "cancelled"):
        return {"job_id": job.id, "status": job.status}
    job.cancel_requested = True
    job_manager.request_cancel(job.id)
    if job.status == "queued":
        job.status = "cancelled"
    db.commit()
    return {"job_id": job.id, "status": job.status, "cancel_requested": True}


def _serialize_model(db: Session, m: TrainedModel) -> dict:
    metrics_rows = db.scalars(select(ModelMetric).where(ModelMetric.model_id == m.id)).all()
    by_split = {r.split_name: {"metrics": r.metrics_json, "charts": r.charts_json} for r in metrics_rows}
    return sanitize_for_json(
        {
            "id": m.id,
            "project_id": m.project_id,
            "dataset_id": m.dataset_id,
            "job_id": m.job_id,
            "algorithm": m.algorithm,
            "task_type": m.task_type,
            "target_column": m.target_column,
            "feature_schema": m.feature_schema_json,
            "hyperparams": m.hyperparams_json,
            "is_recommended": m.is_recommended,
            "training_duration_sec": m.training_duration_sec,
            "cv_metrics": by_split.get("cv", {}).get("metrics", {}),
            "test_metrics": by_split.get("test", {}).get("metrics", {}),
            "charts": by_split.get("test", {}).get("charts", {}),
            "created_at": m.created_at.isoformat(),
        }
    )


@router.get("/models")
def list_trained_models(
    project_id: str | None = Query(default=None),
    task_type: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(TrainedModel).where(TrainedModel.user_id == current_user.id)
    if project_id:
        stmt = stmt.where(TrainedModel.project_id == project_id)
    if task_type:
        stmt = stmt.where(TrainedModel.task_type == task_type)
    rows = db.scalars(stmt.order_by(TrainedModel.created_at.desc())).all()
    return [_serialize_model(db, r) for r in rows]


@router.get("/models/{model_id}")
def get_trained_model(
    model_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.get(TrainedModel, model_id)
    if not m or m.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Model not found.")
    return _serialize_model(db, m)


@router.get("/models/{model_id}/metrics")
def get_model_metrics(
    model_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.get(TrainedModel, model_id)
    if not m or m.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Model not found.")
    data = _serialize_model(db, m)
    return {
        "model_id": m.id,
        "algorithm": m.algorithm,
        "task_type": m.task_type,
        "cv_metrics": data["cv_metrics"],
        "test_metrics": data["test_metrics"],
        "charts": data["charts"],
    }


@router.get("/models/{model_id}/explain")
def explain_model_endpoint(
    model_id: str,
    row_index: int = Query(default=0, ge=0, le=99),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.get(TrainedModel, model_id)
    if not m or m.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Model not found.")
    bundle = load_trusted_bundle(m.artifact_path, current_user.id)
    return explain_trained_model(bundle, row_index=row_index)


@router.get("/models/{model_id}/download")
def download_model_artifact(
    model_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.get(TrainedModel, model_id)
    if not m or m.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Model not found.")
    settings = get_settings()
    safe_path = ensure_within_base(settings.storage_path / "models" / current_user.id, Path(m.artifact_path))
    if not safe_path.exists():
        raise HTTPException(status_code=404, detail="Model artifact missing.")
    return FileResponse(path=str(safe_path), filename=f"{m.algorithm}_{m.id[:8]}.joblib")


@router.delete("/models/{model_id}")
def delete_trained_model(
    model_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.get(TrainedModel, model_id)
    if not m or m.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Model not found.")
    Path(m.artifact_path).unlink(missing_ok=True)
    db.delete(m)
    db.commit()
    return {"message": "Model deleted."}


@router.post("/predict")
def run_single_prediction(
    payload: SinglePredictRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.get(TrainedModel, payload.model_id)
    if not m or m.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Model not found.")
    bundle = load_trusted_bundle(m.artifact_path, current_user.id)
    result = predict_single_record(bundle, payload.features)

    pred_row = Prediction(
        user_id=current_user.id,
        project_id=m.project_id,
        model_id=m.id,
        mode="single",
        input_json=sanitize_for_json(payload.features),
        output_json=result,
        row_count=1,
    )
    db.add(pred_row)
    log_activity(
        db,
        user_id=current_user.id,
        project_id=m.project_id,
        action="prediction_generated",
        resource_type="model",
        resource_id=m.id,
    )
    db.commit()
    return {"prediction_id": pred_row.id, **result}


@router.post("/predict/batch")
async def run_batch_prediction(
    model_id: str = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.get(TrainedModel, model_id)
    if not m or m.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Model not found.")
    safe_name = sanitize_filename(file.filename or "batch.csv")
    if not safe_name.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Batch prediction requires a CSV file.")

    content = await file.read()
    settings = get_settings()
    if len(content) > settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Batch file exceeds size limit.")

    batch_dir = ensure_within_base(
        settings.storage_path / "processed",
        settings.storage_path / "processed" / current_user.id / "predictions",
    )
    batch_dir.mkdir(parents=True, exist_ok=True)
    in_path = ensure_within_base(batch_dir, batch_dir / f"in_{uuid.uuid4().hex[:8]}.csv")
    in_path.write_bytes(content)

    try:
        df_in = pd.read_csv(in_path)
    except Exception as exc:
        in_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"Malformed batch CSV: {exc}") from exc

    bundle = load_trusted_bundle(m.artifact_path, current_user.id)
    out_df = predict_batch_dataframe(bundle, df_in)
    out_path = ensure_within_base(batch_dir, batch_dir / f"pred_{uuid.uuid4().hex[:8]}.csv")
    out_df.to_csv(out_path, index=False)
    in_path.unlink(missing_ok=True)

    pred_row = Prediction(
        user_id=current_user.id,
        project_id=m.project_id,
        model_id=m.id,
        mode="batch",
        output_json={"columns": list(out_df.columns), "preview": sanitize_for_json(out_df.head(20).to_dict(orient="records"))},
        output_file_path=str(out_path),
        row_count=len(out_df),
    )
    db.add(pred_row)
    db.commit()

    return sanitize_for_json(
        {
            "prediction_id": pred_row.id,
            "row_count": len(out_df),
            "columns": list(out_df.columns),
            "preview": out_df.head(20).to_dict(orient="records"),
        }
    )


@router.get("/predictions")
def list_predictions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Prediction)
        .where(Prediction.user_id == current_user.id)
        .order_by(Prediction.created_at.desc())
        .limit(30)
    ).all()
    return sanitize_for_json(
        [
            {
                "id": r.id,
                "model_id": r.model_id,
                "mode": r.mode,
                "row_count": r.row_count,
                "output_json": r.output_json,
                "has_csv": bool(r.output_file_path),
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    )


@router.get("/predictions/{prediction_id}/download")
def download_batch_predictions(
    prediction_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pred = db.get(Prediction, prediction_id)
    if not pred or pred.user_id != current_user.id or not pred.output_file_path:
        raise HTTPException(status_code=404, detail="Batch prediction CSV not found.")
    settings = get_settings()
    safe_path = ensure_within_base(
        settings.storage_path / "processed" / current_user.id, Path(pred.output_file_path)
    )
    return FileResponse(path=str(safe_path), media_type="text/csv", filename=safe_path.name)


async def job_progress_websocket(websocket: WebSocket, job_id: str):
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=4401)
        return
    try:
        decode_token(token, expected_type="access")
    except jwt.InvalidTokenError:
        await websocket.close(code=4401)
        return

    await websocket.accept()
    job_manager.ws_subscribers.setdefault(job_id, []).append(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        subs = job_manager.ws_subscribers.get(job_id, [])
        if websocket in subs:
            subs.remove(websocket)
