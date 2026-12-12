"""Bounded background worker pool and live WebSocket progress tracking for AutoML jobs."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
import time
from typing import Any

from fastapi import WebSocket
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.data_engine.loader import load_dataframe
from app.database.session import SessionLocal
from app.ml_engine.trainer import train_and_evaluate_suite
from app.models.entities import Dataset, DatasetVersion, ModelMetric, TrainedModel, TrainingJob
from app.services.activity_service import log_activity


class JobManager:
    def __init__(self):
        settings = get_settings()
        self.executor = ThreadPoolExecutor(max_workers=max(1, settings.MAX_WORKERS))
        self.ws_subscribers: dict[str, list[WebSocket]] = {}
        self.cancel_flags: dict[str, bool] = {}

    def request_cancel(self, job_id: str) -> None:
        self.cancel_flags[job_id] = True

    def is_cancelled(self, job_id: str) -> bool:
        return self.cancel_flags.get(job_id, False)

    def _run_job_sync(self, job_id: str, loop: asyncio.AbstractEventLoop | None = None) -> None:
        db: Session = SessionLocal()
        t_start = time.perf_counter()
        try:
            job = db.get(TrainingJob, job_id)
            if not job:
                return
            if self.is_cancelled(job_id) or job.cancel_requested:
                job.status = "cancelled"
                db.commit()
                return

            job.status = "running"
            job.started_at = datetime.now(timezone.utc)
            db.commit()

            ds = db.get(Dataset, job.dataset_id)
            if not ds:
                raise ValueError("Dataset no longer exists.")

            version = db.get(DatasetVersion, job.version_id) if job.version_id else None
            if version and Path(version.file_path).exists():
                fmt = "csv" if version.version_number > 1 else ds.file_format
                sheet = None if version.version_number > 1 else ds.sheet_name
                df, _ = load_dataframe(Path(version.file_path), fmt, sheet)
            else:
                df, _ = load_dataframe(Path(ds.file_path), ds.file_format, ds.sheet_name)

            settings = get_settings()
            if len(df) > settings.MAX_ML_SAMPLE_ROWS:
                if job.task_type == "forecasting":
                    # Preserve the input chronology for the forecasting engine's
                    # chronological train/test split and time-series validation.
                    df = df.tail(settings.MAX_ML_SAMPLE_ROWS)
                else:
                    df = df.sample(n=settings.MAX_ML_SAMPLE_ROWS, random_state=42)

            cfg = job.config_json or {}
            artifact_dir = settings.storage_path / "models" / job.user_id / job.id

            def on_progress(algo: str, pct: float, completed: list[str], failed: list[dict[str, str]]):
                job_row = db.get(TrainingJob, job_id)
                if job_row:
                    job_row.current_algorithm = algo
                    job_row.progress_pct = pct
                    job_row.elapsed_seconds = round(time.perf_counter() - t_start, 2)
                    job_row.config_json = {
                        **(job_row.config_json or {}),
                        "completed_models": completed,
                        "failed_models": failed,
                    }
                    db.commit()
                if loop and job_id in self.ws_subscribers:
                    msg = {
                        "job_id": job_id,
                        "status": "running",
                        "current_algorithm": algo,
                        "progress_pct": pct,
                        "elapsed_seconds": round(time.perf_counter() - t_start, 2),
                        "completed_models": completed,
                        "failed_models": failed,
                    }
                    asyncio.run_coroutine_threadsafe(self.broadcast(job_id, msg), loop)

            results = train_and_evaluate_suite(
                df,
                task_type=job.task_type,
                target_column=job.target_column,
                feature_columns=cfg.get("selected_features"),
                algorithms=cfg.get("algorithms", []),
                test_size=float(cfg.get("test_size", 0.2)),
                cv_folds=int(cfg.get("cv_folds", 5)),
                random_seed=int(cfg.get("random_seed", 42)),
                search_budget=cfg.get("search_budget", "fast"),
                metric=cfg.get("metric"),
                artifact_dir=artifact_dir,
                progress_cb=on_progress,
                is_cancelled_cb=lambda: self.is_cancelled(job_id),
                max_hpo_iter=settings.MAX_HPO_ITERATIONS,
            )

            for item in results:
                tm = TrainedModel(
                    user_id=job.user_id,
                    project_id=job.project_id,
                    dataset_id=job.dataset_id,
                    job_id=job.id,
                    algorithm=item["algorithm"],
                    task_type=item["task_type"],
                    target_column=item["target_column"],
                    artifact_path=item["artifact_path"],
                    feature_schema_json=item["feature_schema"],
                    hyperparams_json={
                        "best_params": item["hyperparams"],
                        "hpo_trials": item.get("hpo_trials", []),
                    },
                    is_recommended=bool(item.get("is_recommended", False)),
                    training_duration_sec=float(item["training_duration_sec"]),
                )
                db.add(tm)
                db.flush()

                db.add(
                    ModelMetric(
                        model_id=tm.id,
                        split_name="cv",
                        metrics_json=item["cv_metrics"],
                        charts_json=None,
                    )
                )
                db.add(
                    ModelMetric(
                        model_id=tm.id,
                        split_name="test",
                        metrics_json=item["test_metrics"],
                        charts_json=item["charts"],
                    )
                )

            job = db.get(TrainingJob, job_id)
            if job:
                job.status = "cancelled" if self.is_cancelled(job_id) else "completed"
                job.progress_pct = 100.0 if job.status == "completed" else job.progress_pct
                job.elapsed_seconds = round(time.perf_counter() - t_start, 2)
                job.completed_at = datetime.now(timezone.utc)
                job.config_json = {
                    **(job.config_json or {}),
                    "completed_models": [r["algorithm"] for r in results],
                }
                log_activity(
                    db,
                    user_id=job.user_id,
                    project_id=job.project_id,
                    action="automl_job_finished",
                    resource_type="training_job",
                    resource_id=job.id,
                    details={"status": job.status, "models_trained": len(results)},
                )
                db.commit()

                if loop and job_id in self.ws_subscribers:
                    asyncio.run_coroutine_threadsafe(
                        self.broadcast(
                            job_id,
                            {
                                "job_id": job_id,
                                "status": job.status,
                                "progress_pct": job.progress_pct,
                                "elapsed_seconds": job.elapsed_seconds,
                                "completed_models": [r["algorithm"] for r in results],
                            },
                        ),
                        loop,
                    )
        except Exception as exc:
            job = db.get(TrainingJob, job_id)
            if job:
                job.status = "failed"
                job.error_message = str(exc)
                job.elapsed_seconds = round(time.perf_counter() - t_start, 2)
                job.completed_at = datetime.now(timezone.utc)
                db.commit()
        finally:
            self.cancel_flags.pop(job_id, None)
            db.close()

    def submit_job(self, job_id: str, loop: asyncio.AbstractEventLoop | None = None) -> None:
        self.cancel_flags[job_id] = False
        self.executor.submit(self._run_job_sync, job_id, loop)

    async def broadcast(self, job_id: str, payload: dict[str, Any]) -> None:
        sockets = list(self.ws_subscribers.get(job_id, []))
        for ws in sockets:
            try:
                await ws.send_json(payload)
            except Exception:
                pass


job_manager = JobManager()
