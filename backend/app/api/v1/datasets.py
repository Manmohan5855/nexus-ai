"""Dataset upload, sample import, preview, profiling, download, and deletion endpoints."""

from pathlib import Path
from typing import Any
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.deps import get_current_user
from app.data_engine.cleaner import suggest_cleaning_plan
from app.data_engine.loader import ALLOWED_EXTENSIONS, get_excel_sheets, load_dataframe
from app.data_engine.profiler import profile_dataframe
from app.data_engine.samples import SAMPLE_CATALOG, SAMPLES_DIR, ensure_sample_datasets
from app.database.session import get_db
from app.models.entities import Dataset, DatasetVersion, Project, User
from app.schemas.datasets import DatasetResponse, DatasetVersionResponse
from app.services.activity_service import log_activity
from app.utils.files import ensure_within_base, sanitize_filename, sanitize_for_json

router = APIRouter(prefix="/datasets", tags=["Datasets"])


def get_owned_dataset(db: Session, dataset_id: str, user: User) -> Dataset:
    ds = db.get(Dataset, dataset_id)
    if not ds or ds.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found.")
    return ds


def get_latest_version_and_df(db: Session, dataset: Dataset) -> tuple[DatasetVersion | None, pd.DataFrame]:
    latest = db.scalar(
        select(DatasetVersion)
        .where(DatasetVersion.dataset_id == dataset.id)
        .order_by(DatasetVersion.version_number.desc())
    )
    if latest and Path(latest.file_path).exists():
        fmt = "csv" if latest.version_number > 1 else dataset.file_format
        sheet = None if latest.version_number > 1 else dataset.sheet_name
        df, _ = load_dataframe(Path(latest.file_path), fmt, sheet)
        return latest, df

    df, _ = load_dataframe(Path(dataset.file_path), dataset.file_format, dataset.sheet_name)
    return latest, df


def _to_dataset_response(db: Session, ds: Dataset) -> DatasetResponse:
    latest_ver = db.scalar(
        select(DatasetVersion.version_number)
        .where(DatasetVersion.dataset_id == ds.id)
        .order_by(DatasetVersion.version_number.desc())
    ) or 1
    return DatasetResponse(
        id=ds.id,
        project_id=ds.project_id,
        name=ds.name,
        original_filename=ds.original_filename,
        file_format=ds.file_format,
        sheet_name=ds.sheet_name,
        row_count=ds.row_count,
        column_count=ds.column_count,
        file_size_bytes=ds.file_size_bytes,
        quality_score=ds.quality_score,
        is_demo=ds.is_demo,
        latest_version=latest_ver,
        created_at=ds.created_at,
        updated_at=ds.updated_at,
    )


@router.get("/samples")
def list_sample_datasets():
    """List documented demonstration datasets (no authentication required to inspect catalog)."""
    ensure_sample_datasets()
    return {"samples": list(SAMPLE_CATALOG.values())}


@router.post("/samples/{sample_key}/import", response_model=DatasetResponse, status_code=status.HTTP_201_CREATED)
def import_sample_dataset(
    sample_key: str,
    project_id: str = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if sample_key not in SAMPLE_CATALOG:
        raise HTTPException(status_code=404, detail="Unknown sample dataset.")
    project = db.get(Project, project_id)
    if not project or project.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Project not found.")

    ensure_sample_datasets()
    meta = SAMPLE_CATALOG[sample_key]
    src_path = SAMPLES_DIR / meta["filename"]
    settings = get_settings()

    dataset_id = str(uuid.uuid4())
    dest_dir = ensure_within_base(
        settings.storage_path / "uploads",
        settings.storage_path / "uploads" / current_user.id / dataset_id,
    )
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_path = ensure_within_base(dest_dir, dest_dir / meta["filename"])
    dest_path.write_bytes(src_path.read_bytes())

    df, _ = load_dataframe(dest_path, "csv")
    profile = profile_dataframe(df)

    ds = Dataset(
        id=dataset_id,
        user_id=current_user.id,
        project_id=project.id,
        name=meta["name"],
        original_filename=meta["filename"],
        file_format="csv",
        file_path=str(dest_path),
        row_count=profile["shape"]["rows"],
        column_count=profile["shape"]["columns"],
        file_size_bytes=dest_path.stat().st_size,
        quality_score=profile["quality_score"],
        profile_json=profile,
        is_demo=True,
    )
    db.add(ds)
    db.flush()

    db.add(
        DatasetVersion(
            dataset_id=ds.id,
            user_id=current_user.id,
            version_number=1,
            file_path=str(dest_path),
            row_count=ds.row_count,
            column_count=ds.column_count,
            quality_score=ds.quality_score,
            profile_json=profile,
            notes=f"Imported documented sample dataset: {meta['source']}",
        )
    )
    log_activity(
        db,
        user_id=current_user.id,
        project_id=project.id,
        action="sample_dataset_imported",
        resource_type="dataset",
        resource_id=ds.id,
        details={"sample_key": sample_key},
    )
    db.commit()
    db.refresh(ds)
    return _to_dataset_response(db, ds)


@router.post("/inspect-excel")
async def inspect_excel_sheets(
    file: UploadFile = File(...),
    _current_user: User = Depends(get_current_user),
):
    """Return sheet names of an uploaded XLSX file before import."""
    settings = get_settings()
    safe_name = sanitize_filename(file.filename or "workbook.xlsx")
    if not safe_name.lower().endswith(".xlsx"):
        raise HTTPException(status_code=400, detail="Only .xlsx files support sheet inspection.")

    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(status_code=413, detail=f"File exceeds {settings.MAX_UPLOAD_SIZE_MB} MB limit.")

    tmp_dir = settings.storage_path / "uploads" / "_inspect"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    tmp_file = tmp_dir / f"{uuid.uuid4()}.xlsx"
    try:
        tmp_file.write_bytes(content)
        sheets = get_excel_sheets(tmp_file)
        return {"filename": safe_name, "sheets": sheets}
    finally:
        tmp_file.unlink(missing_ok=True)


@router.post("/upload", response_model=DatasetResponse, status_code=status.HTTP_201_CREATED)
async def upload_dataset(
    project_id: str = Form(...),
    name: str | None = Form(default=None),
    sheet_name: str | None = Form(default=None),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = db.get(Project, project_id)
    if not project or project.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Project not found.")

    safe_name = sanitize_filename(file.filename or "upload.csv")
    ext = Path(safe_name).suffix.lower().lstrip(".")
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '.{ext}'. Allowed formats: CSV, XLSX, JSON, TSV.",
        )

    settings = get_settings()
    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > max_bytes:
        raise HTTPException(status_code=413, detail=f"File exceeds {settings.MAX_UPLOAD_SIZE_MB} MB limit.")

    dataset_id = str(uuid.uuid4())
    dest_dir = ensure_within_base(
        settings.storage_path / "uploads",
        settings.storage_path / "uploads" / current_user.id / dataset_id,
    )
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_path = ensure_within_base(dest_dir, dest_dir / safe_name)
    dest_path.write_bytes(content)

    try:
        df, used_sheet = load_dataframe(dest_path, ext, sheet_name)
    except Exception:
        dest_path.unlink(missing_ok=True)
        raise

    profile = profile_dataframe(df)
    ds = Dataset(
        id=dataset_id,
        user_id=current_user.id,
        project_id=project.id,
        name=(name or Path(safe_name).stem)[:160],
        original_filename=safe_name,
        file_format=ext,
        file_path=str(dest_path),
        sheet_name=used_sheet,
        row_count=profile["shape"]["rows"],
        column_count=profile["shape"]["columns"],
        file_size_bytes=len(content),
        quality_score=profile["quality_score"],
        profile_json=profile,
        is_demo=False,
    )
    db.add(ds)
    db.flush()

    db.add(
        DatasetVersion(
            dataset_id=ds.id,
            user_id=current_user.id,
            version_number=1,
            file_path=str(dest_path),
            row_count=ds.row_count,
            column_count=ds.column_count,
            quality_score=ds.quality_score,
            profile_json=profile,
            notes="Original uploaded dataset",
        )
    )
    log_activity(
        db,
        user_id=current_user.id,
        project_id=project.id,
        action="dataset_uploaded",
        resource_type="dataset",
        resource_id=ds.id,
        details={"filename": safe_name, "rows": ds.row_count, "columns": ds.column_count},
    )
    db.commit()
    db.refresh(ds)
    return _to_dataset_response(db, ds)


@router.get("", response_model=list[DatasetResponse])
def list_datasets(
    project_id: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Dataset).where(Dataset.user_id == current_user.id)
    if project_id:
        stmt = stmt.where(Dataset.project_id == project_id)
    stmt = stmt.order_by(Dataset.updated_at.desc())
    rows = db.scalars(stmt).all()
    return [_to_dataset_response(db, r) for r in rows]


@router.get("/{dataset_id}", response_model=DatasetResponse)
def get_dataset(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, dataset_id, current_user)
    return _to_dataset_response(db, ds)


@router.get("/{dataset_id}/versions", response_model=list[DatasetVersionResponse])
def list_dataset_versions(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, dataset_id, current_user)
    return db.scalars(
        select(DatasetVersion)
        .where(DatasetVersion.dataset_id == ds.id)
        .order_by(DatasetVersion.version_number.desc())
    ).all()


@router.get("/{dataset_id}/preview")
def preview_dataset(
    dataset_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    search: str | None = Query(default=None, max_length=120),
    sort_by: str | None = Query(default=None, max_length=120),
    sort_dir: str = Query(default="asc", pattern="^(asc|desc)$"),
    filter_col: str | None = Query(default=None, max_length=120),
    filter_val: str | None = Query(default=None, max_length=120),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, dataset_id, current_user)
    version, df = get_latest_version_and_df(db, ds)

    filtered = df
    if filter_col and filter_col in filtered.columns and filter_val is not None and filter_val != "":
        filtered = filtered[filtered[filter_col].astype(str).str.contains(filter_val, case=False, na=False)]

    if search and search.strip():
        q = search.strip().lower()
        mask = filtered.astype(str).apply(lambda col: col.str.lower().str.contains(q, na=False)).any(axis=1)
        filtered = filtered[mask]

    if sort_by and sort_by in filtered.columns:
        filtered = filtered.sort_values(by=sort_by, ascending=(sort_dir == "asc"), na_position="last")

    total_rows = len(filtered)
    start = (page - 1) * page_size
    page_df = filtered.iloc[start : start + page_size]

    return sanitize_for_json(
        {
            "dataset_id": ds.id,
            "version_number": version.version_number if version else 1,
            "columns": [str(c) for c in df.columns],
            "total_rows": total_rows,
            "page": page,
            "page_size": page_size,
            "rows": page_df.to_dict(orient="records"),
        }
    )


@router.get("/{dataset_id}/profile")
def get_dataset_profile(
    dataset_id: str,
    refresh: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, dataset_id, current_user)
    version, df = get_latest_version_and_df(db, ds)
    if not refresh and ds.profile_json:
        profile = ds.profile_json
    else:
        profile = profile_dataframe(df)
        ds.profile_json = profile
        ds.quality_score = profile["quality_score"]
        db.commit()

    return sanitize_for_json(
        {
            "dataset_id": ds.id,
            "version_number": version.version_number if version else 1,
            "profile": profile,
            "recommended_cleaning_plan": suggest_cleaning_plan(df, profile),
        }
    )


@router.get("/{dataset_id}/download")
def download_dataset(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, dataset_id, current_user)
    version, df = get_latest_version_and_df(db, ds)
    settings = get_settings()
    out_dir = settings.storage_path / "processed" / current_user.id / ds.id
    out_dir.mkdir(parents=True, exist_ok=True)
    ver_num = version.version_number if version else 1
    export_path = ensure_within_base(out_dir, out_dir / f"{sanitize_filename(ds.name)}_v{ver_num}.csv")
    df.to_csv(export_path, index=False)
    return FileResponse(
        path=str(export_path),
        media_type="text/csv",
        filename=export_path.name,
    )


@router.delete("/{dataset_id}")
def delete_dataset(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, dataset_id, current_user)
    log_activity(
        db,
        user_id=current_user.id,
        project_id=ds.project_id,
        action="dataset_deleted",
        resource_type="dataset",
        resource_id=ds.id,
        details={"name": ds.name},
    )
    db.delete(ds)
    db.commit()
    return {"message": "Dataset deleted."}
