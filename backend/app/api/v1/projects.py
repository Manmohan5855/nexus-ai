"""Project management API endpoints with strict ownership isolation."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.database.session import get_db
from app.models.entities import Dataset, Project, Report, TrainedModel, User
from app.schemas.projects import ProjectCreateRequest, ProjectResponse, ProjectUpdateRequest
from app.services.activity_service import log_activity

router = APIRouter(prefix="/projects", tags=["Projects"])


def _enrich_project(db: Session, project: Project) -> ProjectResponse:
    dataset_count = db.scalar(
        select(func.count(Dataset.id)).where(Dataset.project_id == project.id)
    ) or 0
    model_count = db.scalar(
        select(func.count(TrainedModel.id)).where(TrainedModel.project_id == project.id)
    ) or 0
    report_count = db.scalar(
        select(func.count(Report.id)).where(Report.project_id == project.id)
    ) or 0
    return ProjectResponse(
        id=project.id,
        user_id=project.user_id,
        name=project.name,
        description=project.description,
        is_archived=project.is_archived,
        config_json=project.config_json,
        dataset_count=dataset_count,
        model_count=model_count,
        report_count=report_count,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


def _get_owned_project(db: Session, project_id: str, user: User) -> Project:
    project = db.get(Project, project_id)
    if not project or project.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return project


@router.get("", response_model=list[ProjectResponse])
def list_projects(
    q: str | None = Query(default=None, max_length=100),
    include_archived: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Project).where(Project.user_id == current_user.id)
    if not include_archived:
        stmt = stmt.where(Project.is_archived.is_(False))
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(Project.name.ilike(pattern) | Project.description.ilike(pattern))
    stmt = stmt.order_by(Project.updated_at.desc())
    projects = db.scalars(stmt).all()
    return [_enrich_project(db, p) for p in projects]


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = Project(
        user_id=current_user.id,
        name=payload.name.strip(),
        description=payload.description.strip() if payload.description else None,
        config_json=payload.config_json or {},
    )
    db.add(project)
    db.flush()
    log_activity(
        db,
        user_id=current_user.id,
        project_id=project.id,
        action="project_created",
        resource_type="project",
        resource_id=project.id,
        details={"name": project.name},
    )
    db.commit()
    db.refresh(project)
    return _enrich_project(db, project)


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = _get_owned_project(db, project_id, current_user)
    return _enrich_project(db, project)


@router.patch("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: str,
    payload: ProjectUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = _get_owned_project(db, project_id, current_user)
    if payload.name is not None:
        project.name = payload.name.strip()
    if payload.description is not None:
        project.description = payload.description.strip()
    if payload.is_archived is not None:
        project.is_archived = payload.is_archived
    if payload.config_json is not None:
        project.config_json = payload.config_json

    log_activity(
        db,
        user_id=current_user.id,
        project_id=project.id,
        action="project_updated",
        resource_type="project",
        resource_id=project.id,
    )
    db.commit()
    db.refresh(project)
    return _enrich_project(db, project)


@router.post("/{project_id}/duplicate", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def duplicate_project(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    source = _get_owned_project(db, project_id, current_user)
    copy = Project(
        user_id=current_user.id,
        name=f"{source.name} (Copy)",
        description=source.description,
        config_json=dict(source.config_json) if source.config_json else {},
    )
    db.add(copy)
    db.flush()
    log_activity(
        db,
        user_id=current_user.id,
        project_id=copy.id,
        action="project_duplicated",
        resource_type="project",
        resource_id=copy.id,
        details={"source_project_id": source.id},
    )
    db.commit()
    db.refresh(copy)
    return _enrich_project(db, copy)


@router.delete("/{project_id}")
def delete_project(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = _get_owned_project(db, project_id, current_user)
    log_activity(
        db,
        user_id=current_user.id,
        action="project_deleted",
        resource_type="project",
        resource_id=project.id,
        details={"name": project.name},
    )
    db.delete(project)
    db.commit()
    return {"message": "Project deleted."}
