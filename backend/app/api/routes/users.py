from datetime import datetime, timezone
import math
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_user_permission_codes, require_permission
from app.api.rbac import (
    ELEVATED_ROLES,
    MANAGER_ALLOWED_TARGET_ROLES,
    SUPER_ADMIN_ROLE,
    ensure_can_assign_roles,
    ensure_can_manage_target_user,
    ensure_can_view_user,
    is_manager_scoped,
    is_super_admin,
    resolve_department_for_create,
)
from app.core.security import hash_password
from app.db.session import get_db
from app.models.refresh_token import RefreshToken
from app.models.role import Role
from app.models.user import User
from app.schemas.common import MessageResponse, PaginatedResponse
from app.schemas.role import RoleSummaryResponse
from app.schemas.user import (
    AccountStatus,
    UserCreateRequest,
    UserResponse,
    UserRolesUpdateRequest,
    UserStatusUpdateRequest,
    UserUpdateRequest,
)

router = APIRouter(prefix="/api/users", tags=["User Management"])


def _serialize_user(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        status=user.status,
        department=user.department,
        roles=[
            RoleSummaryResponse.model_validate(role)
            for role in sorted(user.roles, key=lambda r: r.name)
        ],
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


@router.get("/meta/assignable-roles", response_model=list[RoleSummaryResponse])
def list_assignable_roles(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RoleSummaryResponse]:
    """Return the subset of roles the caller is permitted to assign when creating/editing users."""
    perms = set(get_user_permission_codes(current_user))
    if "users.create" not in perms and "users.assign_roles" not in perms:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing permission to view assignable roles.",
        )

    roles = list(db.scalars(select(Role).order_by(Role.name.asc())).all())
    if is_super_admin(current_user):
        allowed = roles
    elif is_manager_scoped(current_user):
        allowed = [r for r in roles if r.name in MANAGER_ALLOWED_TARGET_ROLES]
    else:
        allowed = [r for r in roles if r.name != SUPER_ADMIN_ROLE]

    return [RoleSummaryResponse.model_validate(role) for role in allowed]


def _get_active_user_or_404(db: Session, user_id: uuid.UUID) -> User:
    user = db.scalar(select(User).where(User.id == user_id, User.deleted_at.is_(None)))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )
    return user


def _load_roles_by_ids(db: Session, role_ids: list[uuid.UUID]) -> list[Role]:
    roles = list(db.scalars(select(Role).where(Role.id.in_(role_ids))).all())
    if len(roles) != len(set(role_ids)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more specified role IDs do not exist.",
        )
    return roles


def _revoke_user_refresh_tokens(db: Session, user_id: uuid.UUID) -> None:
    now = datetime.now(timezone.utc)
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )


@router.get("", response_model=PaginatedResponse[UserResponse])
def list_users(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    search: str | None = Query(default=None, max_length=120),
    status_filter: AccountStatus | None = Query(default=None, alias="status"),
    role: str | None = Query(default=None, max_length=50),
    department: str | None = Query(default=None, max_length=100),
    current_user: User = Depends(require_permission("users.read")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[UserResponse]:
    """Return a paginated, searchable, filterable list of non-deleted users."""
    if is_manager_scoped(current_user) and not current_user.department:
        return PaginatedResponse[UserResponse](
            items=[],
            total=0,
            page=page,
            page_size=page_size,
            total_pages=0,
        )

    filters = [User.deleted_at.is_(None)]

    if is_manager_scoped(current_user):
        filters.append(User.department == current_user.department)
        filters.append(~User.roles.any(Role.name.in_(ELEVATED_ROLES)))
    elif department is not None and department.strip():
        filters.append(User.department.ilike(f"%{department.strip()}%"))

    if search is not None and search.strip():
        term = f"%{search.strip()}%"
        filters.append(or_(User.full_name.ilike(term), User.email.ilike(term)))

    if status_filter is not None:
        filters.append(User.status == status_filter)

    if role is not None and role.strip():
        filters.append(User.roles.any(Role.name == role.strip()))

    total = db.scalar(select(func.count()).select_from(User).where(*filters)) or 0
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    stmt = (
        select(User)
        .where(*filters)
        .order_by(User.created_at.desc(), User.email.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    users = list(db.scalars(stmt).all())

    return PaginatedResponse[UserResponse](
        items=[_serialize_user(user) for user in users],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateRequest,
    current_user: User = Depends(require_permission("users.create")),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Create a new user with assigned roles, enforcing privilege & department rules."""
    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    roles = _load_roles_by_ids(db, payload.role_ids)
    ensure_can_assign_roles(current_user, roles)
    resolved_department = resolve_department_for_create(current_user, payload.department)

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        status=payload.status,
        department=resolved_department,
    )
    user.roles = roles
    db.add(user)
    db.commit()
    db.refresh(user)
    return _serialize_user(user)


@router.get("/{user_id}", response_model=UserResponse)
def get_user_detail(
    user_id: uuid.UUID,
    current_user: User = Depends(require_permission("users.read")),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Fetch an individual user record within caller visibility scope."""
    target = _get_active_user_or_404(db, user_id)
    ensure_can_view_user(current_user, target)
    return _serialize_user(target)


@router.patch("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: uuid.UUID,
    payload: UserUpdateRequest,
    current_user: User = Depends(require_permission("users.update")),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Update user details (name, email, department), enforcing escalation & scope rules."""
    target = _get_active_user_or_404(db, user_id)
    ensure_can_manage_target_user(current_user, target, allow_self=True)

    fields_set = payload.model_fields_set
    if "full_name" in fields_set and payload.full_name is not None:
        target.full_name = payload.full_name

    if "email" in fields_set and payload.email is not None and payload.email != target.email:
        conflict = db.scalar(
            select(User).where(User.email == payload.email, User.id != target.id)
        )
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another user already uses that email.",
            )
        target.email = payload.email

    if "department" in fields_set:
        if is_manager_scoped(current_user) and payload.department != current_user.department:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Managers cannot move users outside their own department.",
            )
        target.department = payload.department

    db.commit()
    db.refresh(target)
    return _serialize_user(target)


@router.delete("/{user_id}", response_model=MessageResponse)
def soft_delete_user(
    user_id: uuid.UUID,
    current_user: User = Depends(require_permission("users.delete")),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Soft-delete a user and immediately revoke all active refresh sessions."""
    target = _get_active_user_or_404(db, user_id)
    ensure_can_manage_target_user(current_user, target, allow_self=False)

    target.deleted_at = datetime.now(timezone.utc)
    target.status = "inactive"
    _revoke_user_refresh_tokens(db, target.id)
    db.commit()
    return MessageResponse(message="User deleted successfully.")


@router.patch("/{user_id}/status", response_model=UserResponse)
def update_user_status(
    user_id: uuid.UUID,
    payload: UserStatusUpdateRequest,
    current_user: User = Depends(require_permission("users.manage_status")),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Activate, deactivate, or suspend an account; revokes refresh tokens when non-active."""
    target = _get_active_user_or_404(db, user_id)
    ensure_can_manage_target_user(current_user, target, allow_self=False)

    target.status = payload.status
    if payload.status != "active":
        _revoke_user_refresh_tokens(db, target.id)
    db.commit()
    db.refresh(target)
    return _serialize_user(target)


@router.put("/{user_id}/roles", response_model=UserResponse)
def assign_user_roles(
    user_id: uuid.UUID,
    payload: UserRolesUpdateRequest,
    current_user: User = Depends(require_permission("users.assign_roles")),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Replace a user's roles, blocking self-role edits and Super Admin escalation."""
    target = _get_active_user_or_404(db, user_id)
    ensure_can_manage_target_user(current_user, target, allow_self=False)

    new_roles = _load_roles_by_ids(db, payload.role_ids)
    ensure_can_assign_roles(current_user, new_roles)

    target.roles = new_roles
    db.commit()
    db.refresh(target)
    return _serialize_user(target)
