"""Pydantic schemas for projects, activity logs, and settings."""

from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class ProjectCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=140)
    description: str | None = Field(default=None, max_length=2000)
    config_json: dict[str, Any] | None = None


class ProjectUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=140)
    description: str | None = Field(default=None, max_length=2000)
    is_archived: bool | None = None
    config_json: dict[str, Any] | None = None


class ProjectResponse(BaseModel):
    id: str
    user_id: str
    name: str
    description: str | None
    is_archived: bool
    config_json: dict[str, Any] | None
    dataset_count: int = 0
    model_count: int = 0
    report_count: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ActivityLogResponse(BaseModel):
    id: str
    project_id: str | None
    action: str
    resource_type: str
    resource_id: str | None
    details_json: dict[str, Any] | None
    created_at: datetime

    model_config = {"from_attributes": True}


class UserSettingResponse(BaseModel):
    theme: str
    reduced_motion: bool
    preferred_ollama_model: str
    preferences_json: dict[str, Any] | None = None

    model_config = {"from_attributes": True}


class UserSettingUpdateRequest(BaseModel):
    theme: str | None = Field(default=None, pattern="^(dark|light)$")
    reduced_motion: bool | None = None
    preferred_ollama_model: str | None = Field(default=None, min_length=2, max_length=80)
    preferences_json: dict[str, Any] | None = None
