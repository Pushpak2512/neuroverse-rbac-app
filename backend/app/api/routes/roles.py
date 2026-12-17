import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_permission
from app.api.rbac import (
    SUPER_ADMIN_ROLE,
    ensure_can_grant_permissions,
    is_super_admin,
)
from app.db.session import get_db
from app.models.permission import Permission
from app.models.role import Role
from app.models.user import User, UserRole
from app.schemas.common import MessageResponse
from app.schemas.permission import PermissionResponse
from app.schemas.role import (
    RoleCreateRequest,
    RolePermissionsUpdateRequest,
    RoleResponse,
    RoleUpdateRequest,
)

router = APIRouter(prefix="/api/roles", tags=["Role Management"])


def _serialize_role(db: Session, role: Role) -> RoleResponse:
    active_count = (
        db.scalar(
            select(func.count(UserRole.user_id))
            .join(User, User.id == UserRole.user_id)
            .where(UserRole.role_id == role.id, User.deleted_at.is_(None))
        )
        or 0
    )
    perms = [
        PermissionResponse.model_validate(p)
        for p in sorted(role.permissions, key=lambda item: item.code)
    ]
    return RoleResponse(
        id=role.id,
        name=role.name,
        description=role.description,
        is_system=role.is_system,
        permissions=perms,
        user_count=active_count,
        created_at=role.created_at,
        updated_at=role.updated_at,
    )


def _get_role_or_404(db: Session, role_id: uuid.UUID) -> Role:
    role = db.scalar(select(Role).where(Role.id == role_id))
    if role is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Role not found.")
    return role


def _load_permissions_by_ids(db: Session, permission_ids: list[uuid.UUID]) -> list[Permission]:
    unique_ids = list(dict.fromkeys(permission_ids))
    if not unique_ids:
        return []
    perms = list(db.scalars(select(Permission).where(Permission.id.in_(unique_ids))).all())
    if len(perms) != len(unique_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more specified permission IDs do not exist.",
        )
    return perms


@router.get("", response_model=list[RoleResponse])
def list_roles(
    _current_user: User = Depends(require_permission("roles.read")),
    db: Session = Depends(get_db),
) -> list[RoleResponse]:
    """List all roles along with their assigned permissions."""
    roles = list(db.scalars(select(Role).order_by(Role.name.asc())).all())
    return [_serialize_role(db, role) for role in roles]


@router.post("", response_model=RoleResponse, status_code=status.HTTP_201_CREATED)
def create_role(
    payload: RoleCreateRequest,
    current_user: User = Depends(require_permission("roles.create")),
    db: Session = Depends(get_db),
) -> RoleResponse:
    """Create a custom role and optionally attach permissions the caller holds."""
    existing = db.scalar(select(Role).where(func.lower(Role.name) == payload.name.lower()))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A role with this name already exists.",
        )

    perms = _load_permissions_by_ids(db, payload.permission_ids)
    ensure_can_grant_permissions(current_user, perms)

    role = Role(name=payload.name, description=payload.description, is_system=False)
    role.permissions = perms
    db.add(role)
    db.commit()
    db.refresh(role)
    return _serialize_role(db, role)


@router.get("/{role_id}", response_model=RoleResponse)
def get_role(
    role_id: uuid.UUID,
    _current_user: User = Depends(require_permission("roles.read")),
    db: Session = Depends(get_db),
) -> RoleResponse:
    """Get a single role and its assigned permissions."""
    role = _get_role_or_404(db, role_id)
    return _serialize_role(db, role)


@router.patch("/{role_id}", response_model=RoleResponse)
def update_role(
    role_id: uuid.UUID,
    payload: RoleUpdateRequest,
    current_user: User = Depends(require_permission("roles.update")),
    db: Session = Depends(get_db),
) -> RoleResponse:
    """Update a role's name/description; core system role names are immutable."""
    role = _get_role_or_404(db, role_id)

    if role.name == SUPER_ADMIN_ROLE and not is_super_admin(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Super Admin can modify the Super Admin role.",
        )

    fields_set = payload.model_fields_set
    if "name" in fields_set and payload.name is not None and payload.name != role.name:
        if role.is_system:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Core system roles cannot be renamed.",
            )
        conflict = db.scalar(
            select(Role).where(func.lower(Role.name) == payload.name.lower(), Role.id != role.id)
        )
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another role already uses that name.",
            )
        role.name = payload.name

    if "description" in fields_set:
        role.description = payload.description

    db.commit()
    db.refresh(role)
    return _serialize_role(db, role)


@router.delete("/{role_id}", response_model=MessageResponse)
def delete_role(
    role_id: uuid.UUID,
    _current_user: User = Depends(require_permission("roles.delete")),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Delete a custom role if it is not a system role and has no active assigned users."""
    role = _get_role_or_404(db, role_id)
    if role.is_system:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Core system roles cannot be deleted.",
        )

    active_users = (
        db.scalar(
            select(func.count(UserRole.user_id))
            .join(User, User.id == UserRole.user_id)
            .where(UserRole.role_id == role.id, User.deleted_at.is_(None))
        )
        or 0
    )
    if active_users > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete a role while active users are assigned to it.",
        )

    db.delete(role)
    db.commit()
    return MessageResponse(message="Role deleted successfully.")


@router.put("/{role_id}/permissions", response_model=RoleResponse)
def assign_role_permissions(
    role_id: uuid.UUID,
    payload: RolePermissionsUpdateRequest,
    current_user: User = Depends(require_permission("roles.assign_permissions")),
    db: Session = Depends(get_db),
) -> RoleResponse:
    """Dynamically assign/remove permissions for a role, enforcing anti-escalation."""
    role = _get_role_or_404(db, role_id)

    if role.name == SUPER_ADMIN_ROLE and not is_super_admin(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Super Admin can modify the Super Admin role.",
        )

    perms = _load_permissions_by_ids(db, payload.permission_ids)
    ensure_can_grant_permissions(current_user, perms)

    if role.name == SUPER_ADMIN_ROLE:
        perm_codes = {p.code for p in perms}
        if "roles.assign_permissions" not in perm_codes or "users.assign_roles" not in perm_codes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Super Admin role must retain core management permissions.",
            )

    role.permissions = perms
    db.commit()
    db.refresh(role)
    return _serialize_role(db, role)
