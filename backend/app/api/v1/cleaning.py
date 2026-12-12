"""Data quality cleaning preview, apply, undo, and history endpoints."""

import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.datasets import get_latest_version_and_df, get_owned_dataset
from app.core.config import get_settings
from app.core.deps import get_current_user
from app.data_engine.cleaner import apply_cleaning_operations, compare_before_after
from app.data_engine.profiler import profile_dataframe
from app.database.session import get_db
from app.models.entities import CleaningOperation, DatasetVersion, User
from app.schemas.datasets import CleaningOperationResponse, CleaningPipelineRequest, CleaningUndoRequest
from app.services.activity_service import log_activity
from app.utils.files import ensure_within_base, sanitize_for_json

router = APIRouter(prefix="/cleaning", tags=["Data Cleaning"])


@router.post("/preview")
def preview_cleaning(
    payload: CleaningPipelineRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, payload.dataset_id, current_user)
    _, before_df = get_latest_version_and_df(db, ds)
    ops = [s.model_dump() for s in payload.operations]
    after_df, execution_notes = apply_cleaning_operations(before_df, ops)
    comparison = compare_before_after(before_df, after_df)
    comparison["execution_notes"] = execution_notes
    return comparison


@router.post("/apply")
def apply_cleaning(
    payload: CleaningPipelineRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, payload.dataset_id, current_user)
    latest_ver, before_df = get_latest_version_and_df(db, ds)
    ops = [s.model_dump() for s in payload.operations]
    after_df, execution_notes = apply_cleaning_operations(before_df, ops)
    comparison = compare_before_after(before_df, after_df)
    after_profile = profile_dataframe(after_df)

    next_ver_num = (latest_ver.version_number if latest_ver else 1) + 1
    settings = get_settings()
    proc_dir = ensure_within_base(
        settings.storage_path / "processed",
        settings.storage_path / "processed" / current_user.id / ds.id,
    )
    proc_dir.mkdir(parents=True, exist_ok=True)
    out_path = ensure_within_base(proc_dir, proc_dir / f"v{next_ver_num}_{uuid.uuid4().hex[:8]}.csv")
    after_df.to_csv(out_path, index=False)

    new_version = DatasetVersion(
        dataset_id=ds.id,
        user_id=current_user.id,
        version_number=next_ver_num,
        file_path=str(out_path),
        row_count=after_profile["shape"]["rows"],
        column_count=after_profile["shape"]["columns"],
        quality_score=after_profile["quality_score"],
        profile_json=after_profile,
        notes=payload.notes or f"Applied {len(ops)} cleaning operation(s)",
    )
    db.add(new_version)
    db.flush()

    op_record = CleaningOperation(
        dataset_id=ds.id,
        version_id=new_version.id,
        user_id=current_user.id,
        operation_type="+".join(s.operation for s in payload.operations)[:64],
        params_json={"operations": ops, "notes": execution_notes},
        before_summary_json=comparison["before"],
        after_summary_json=comparison["after"],
    )
    db.add(op_record)

    ds.row_count = after_profile["shape"]["rows"]
    ds.column_count = after_profile["shape"]["columns"]
    ds.quality_score = after_profile["quality_score"]
    ds.profile_json = after_profile

    log_activity(
        db,
        user_id=current_user.id,
        project_id=ds.project_id,
        action="dataset_cleaned",
        resource_type="dataset",
        resource_id=ds.id,
        details={"version": next_ver_num, "quality_score": ds.quality_score},
    )
    db.commit()

    return sanitize_for_json(
        {
            "dataset_id": ds.id,
            "version_number": next_ver_num,
            "comparison": comparison,
            "profile": after_profile,
            "execution_notes": execution_notes,
        }
    )


@router.post("/undo")
def undo_cleaning(
    payload: CleaningUndoRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, payload.dataset_id, current_user)
    versions = db.scalars(
        select(DatasetVersion)
        .where(DatasetVersion.dataset_id == ds.id)
        .order_by(DatasetVersion.version_number.desc())
    ).all()
    if len(versions) <= 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dataset is already at original version 1; nothing to undo.",
        )

    latest = versions[0]
    previous = versions[1]

    ops = db.scalars(
        select(CleaningOperation).where(
            CleaningOperation.dataset_id == ds.id,
            CleaningOperation.version_id == latest.id,
            CleaningOperation.is_reverted.is_(False),
        )
    ).all()
    for op in ops:
        op.is_reverted = True

    db.delete(latest)
    ds.row_count = previous.row_count
    ds.column_count = previous.column_count
    ds.quality_score = previous.quality_score
    ds.profile_json = previous.profile_json

    log_activity(
        db,
        user_id=current_user.id,
        project_id=ds.project_id,
        action="dataset_cleaning_undone",
        resource_type="dataset",
        resource_id=ds.id,
        details={"reverted_to_version": previous.version_number},
    )
    db.commit()

    return {
        "dataset_id": ds.id,
        "restored_version": previous.version_number,
        "quality_score": previous.quality_score,
        "row_count": previous.row_count,
        "column_count": previous.column_count,
    }


@router.get("/history/{dataset_id}", response_model=list[CleaningOperationResponse])
def get_cleaning_history(
    dataset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = get_owned_dataset(db, dataset_id, current_user)
    return db.scalars(
        select(CleaningOperation)
        .where(CleaningOperation.dataset_id == ds.id)
        .order_by(CleaningOperation.created_at.desc())
    ).all()
