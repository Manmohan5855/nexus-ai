"""Professional report generation and download history."""

import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.datasets import get_latest_version_and_df, get_owned_dataset
from app.core.config import get_settings
from app.core.deps import get_current_user
from app.database.session import get_db
from app.models.entities import Report, TrainedModel, User
from app.utils.files import ensure_within_base
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.pdfgen import canvas


router = APIRouter(prefix="/reports", tags=["Reports"])


class ReportRequest(BaseModel):
    project_id: str
    dataset_id: str | None = None
    model_id: str | None = None
    title: str = "NEXUS AI Analysis Report"
    report_format: str = "pdf"


@router.post("", status_code=201)
def generate_report(
    payload: ReportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.report_format not in ("pdf", "csv", "json", "xlsx"):
        raise HTTPException(status_code=400, detail="Unsupported report format.")

    df = None
    if payload.dataset_id:
        ds = get_owned_dataset(db, payload.dataset_id, current_user)
        _, df = get_latest_version_and_df(db, ds)
    model = None
    if payload.model_id:
        model = db.get(TrainedModel, payload.model_id)
        if not model or model.user_id != current_user.id:
            raise HTTPException(status_code=404, detail="Model not found.")

    settings = get_settings()
    report_dir = ensure_within_base(
        settings.storage_path / "reports",
        settings.storage_path / "reports" / current_user.id,
    )
    report_dir.mkdir(parents=True, exist_ok=True)
    report_id = uuid.uuid4().hex
    suffix = payload.report_format
    path = ensure_within_base(report_dir, report_dir / f"{report_id}.{suffix}")

    metadata = {
        "title": payload.title,
        "dataset_id": payload.dataset_id,
        "model_id": payload.model_id,
        "row_count": len(df) if df is not None else None,
        "column_count": len(df.columns) if df is not None else None,
    }

    if payload.report_format == "pdf":
        c = canvas.Canvas(str(path), pagesize=A4)
        width, height = A4
        c.setTitle(payload.title)
        c.setFont("Helvetica-Bold", 18)
        c.drawString(50, height - 60, "NEXUS AI")
        c.setFont("Helvetica-Bold", 14)
        c.drawString(50, height - 90, payload.title)
        c.setFont("Helvetica", 10)
        y = height - 130
        c.drawString(50, y, f"Generated for project: {payload.project_id}")
        y -= 22
        c.drawString(50, y, f"Dataset rows: {metadata['row_count'] or 'N/A'}")
        y -= 18
        c.drawString(50, y, f"Dataset columns: {metadata['column_count'] or 'N/A'}")
        y -= 28
        c.setFont("Helvetica-Bold", 11)
        c.drawString(50, y, "Methodology")
        y -= 18
        c.setFont("Helvetica", 9)
        c.drawString(50, y, "Statistics are computed from the selected dataset and saved model metadata.")
        y -= 18
        c.drawString(50, y, "Correlations indicate association only and do not establish causation.")
        y -= 30
        if model:
            c.setFont("Helvetica-Bold", 11)
            c.drawString(50, y, "Model")
            y -= 18
            c.setFont("Helvetica", 9)
            c.drawString(50, y, f"{model.algorithm} | {model.task_type} | target: {model.target_column or 'None'}")
        c.save()
    elif payload.report_format == "csv":
        if df is None:
            raise HTTPException(status_code=400, detail="CSV reports require a dataset.")
        df.to_csv(path, index=False)
    elif payload.report_format == "json":
        data = {
            "metadata": metadata,
            "profile": df.describe(include="all").fillna("").to_dict() if df is not None else {},
            "model": (
                {
                    "algorithm": model.algorithm,
                    "task_type": model.task_type,
                    "target_column": model.target_column,
                }
                if model
                else None
            ),
        }
        path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    else:
        if df is None:
            raise HTTPException(status_code=400, detail="XLSX reports require a dataset.")
        df.to_excel(path, index=False)

    report = Report(
        user_id=current_user.id,
        project_id=payload.project_id,
        dataset_id=payload.dataset_id,
        model_id=payload.model_id,
        title=payload.title,
        report_format=payload.report_format,
        file_path=str(path),
        metadata_json=metadata,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return {
        "id": report.id,
        "title": report.title,
        "report_format": report.report_format,
        "created_at": report.created_at.isoformat(),
        "download_url": f"/api/v1/reports/{report.id}/download",
    }


@router.get("")
def list_reports(
    project_id: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Report).where(Report.user_id == current_user.id)
    if project_id:
        stmt = stmt.where(Report.project_id == project_id)
    rows = db.scalars(stmt.order_by(Report.created_at.desc()).limit(50)).all()
    return [
        {
            "id": r.id,
            "title": r.title,
            "report_format": r.report_format,
            "dataset_id": r.dataset_id,
            "model_id": r.model_id,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/{report_id}/download")
def download_report(
    report_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = db.get(Report, report_id)
    if not report or report.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Report not found.")
    path = ensure_within_base(
        get_settings().storage_path / "reports" / current_user.id,
        Path(report.file_path),
    )
    if not path.exists():
        raise HTTPException(status_code=404, detail="Report file missing.")
    media = {
        "pdf": "application/pdf",
        "csv": "text/csv",
        "json": "application/json",
        "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }.get(report.report_format, "application/octet-stream")
    return FileResponse(path=str(path), media_type=media, filename=path.name)
