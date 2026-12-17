from collections.abc import Callable
import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import UserMeResponse

# auto_error=False ensures missing Bearer headers return 401 consistently
bearer_scheme = HTTPBearer(auto_error=False)


def get_user_permission_codes(user: User) -> list[str]:
    """Collect sorted unique permission codes across all roles assigned to the user."""
    codes: set[str] = set()
    for role in user.roles:
        for permission in role.permissions:
            codes.add(permission.code)
    return sorted(codes)


def build_user_me(user: User) -> UserMeResponse:
    """Serialize a User ORM instance with current roles and flattened permissions."""
    return UserMeResponse(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        status=user.status,
        department=user.department,
        roles=[role.name for role in user.roles],
        permissions=get_user_permission_codes(user),
        created_at=user.created_at,
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User:
    """Validate Bearer JWT, reload user from DB, and enforce active account status."""
    unauth_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication credentials are missing or invalid.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise unauth_error

    try:
        payload = decode_access_token(credentials.credentials, secret_key=settings.JWT_SECRET_KEY)
        user_id = uuid.UUID(str(payload["sub"]))
    except (jwt.PyJWTError, ValueError):
        raise unauth_error

    user = db.scalar(select(User).where(User.id == user_id, User.deleted_at.is_(None)))
    if user is None:
        raise unauth_error

    if user.status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account is {user.status}. Access denied.",
        )

    return user


def require_permission(permission_code: str) -> Callable[..., User]:
    """Dependency factory enforcing that the active user holds the requested permission."""

    def _permission_dependency(current_user: User = Depends(get_current_user)) -> User:
        if permission_code not in set(get_user_permission_codes(current_user)):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"You do not have permission to perform this action ({permission_code}).",
            )
        return current_user

    return _permission_dependency
