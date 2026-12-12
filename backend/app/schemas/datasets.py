"""Pydantic schemas for datasets, previews, profiles, and cleaning operations."""

from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class DatasetResponse(BaseModel):
    id: str
    project_id: str
    name: str
    original_filename: str
    file_format: str
    sheet_name: str | None
    row_count: int
    column_count: int
    file_size_bytes: int
    quality_score: float | None
    is_demo: bool
    latest_version: int = 1
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class DatasetVersionResponse(BaseModel):
    id: str
    version_number: int
    row_count: int
    column_count: int
    quality_score: float | None
    notes: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class CleaningStepRequest(BaseModel):
    operation: str = Field(min_length=2, max_length=64)
    params: dict[str, Any] = Field(default_factory=dict)


class CleaningPipelineRequest(BaseModel):
    dataset_id: str
    operations: list[CleaningStepRequest] = Field(min_length=1, max_length=25)
    notes: str | None = Field(default=None, max_length=500)


class CleaningUndoRequest(BaseModel):
    dataset_id: str


class CleaningOperationResponse(BaseModel):
    id: str
    dataset_id: str
    version_id: str | None
    operation_type: str
    params_json: dict[str, Any]
    before_summary_json: dict[str, Any] | None
    after_summary_json: dict[str, Any] | None
    is_reverted: bool
    created_at: datetime

    model_config = {"from_attributes": True}
