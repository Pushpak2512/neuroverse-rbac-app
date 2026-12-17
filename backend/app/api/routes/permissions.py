import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_permission
from app.db.session import get_db
from app.models.permission import Permission
from app.models.user import User
from app.schemas.common import MessageResponse
from app.schemas.permission import (
    PermissionCreateRequest,
    PermissionResponse,
    PermissionUpdateRequest,
)

router = APIRouter(prefix="/api/permissions", tags=["Permission Management"])


def _get_permission_or_404(db: Session, permission_id: uuid.UUID) -> Permission:
    perm = db.scalar(select(Permission).where(Permission.id == permission_id))
    if perm is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Permission not found.",
        )
    return perm


@router.get("", response_model=list[PermissionResponse])
def list_permissions(
    _current_user: User = Depends(require_permission("permissions.read")),
    db: Session = Depends(get_db),
) -> list[PermissionResponse]:
    """List all permissions in the system."""
    perms = list(db.scalars(select(Permission).order_by(Permission.code.asc())).all())
    return [PermissionResponse.model_validate(p) for p in perms]


@router.post("", response_model=PermissionResponse, status_code=status.HTTP_201_CREATED)
def create_permission(
    payload: PermissionCreateRequest,
    _current_user: User = Depends(require_permission("permissions.create")),
    db: Session = Depends(get_db),
) -> PermissionResponse:
    """Create a custom permission string."""
    existing = db.scalar(select(Permission).where(Permission.code == payload.code))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A permission with this code already exists.",
        )

    perm = Permission(code=payload.code, description=payload.description, is_system=False)
    db.add(perm)
    db.commit()
    db.refresh(perm)
    return PermissionResponse.model_validate(perm)


@router.patch("/{permission_id}", response_model=PermissionResponse)
def update_permission(
    permission_id: uuid.UUID,
    payload: PermissionUpdateRequest,
    _current_user: User = Depends(require_permission("permissions.update")),
    db: Session = Depends(get_db),
) -> PermissionResponse:
    """Update a permission; core system permission codes cannot be renamed."""
    perm = _get_permission_or_404(db, permission_id)
    fields_set = payload.model_fields_set

    if "code" in fields_set and payload.code is not None and payload.code != perm.code:
        if perm.is_system:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Core system permission codes cannot be renamed.",
            )
        conflict = db.scalar(
            select(Permission).where(Permission.code == payload.code, Permission.id != perm.id)
        )
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another permission already uses that code.",
            )
        perm.code = payload.code

    if "description" in fields_set:
        perm.description = payload.description

    db.commit()
    db.refresh(perm)
    return PermissionResponse.model_validate(perm)


@router.delete("/{permission_id}", response_model=MessageResponse)
def delete_permission(
    permission_id: uuid.UUID,
    _current_user: User = Depends(require_permission("permissions.delete")),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Delete a custom permission; core system permissions cannot be deleted."""
    perm = _get_permission_or_404(db, permission_id)
    if perm.is_system:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Core system permissions cannot be deleted.",
        )

    db.delete(perm)
    db.commit()
    return MessageResponse(message="Permission deleted successfully.")
