from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import build_user_me, get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import UserMeResponse
from app.schemas.user import ProfileUpdateRequest

router = APIRouter(prefix="/api/profile", tags=["Profile"])


@router.get("", response_model=UserMeResponse)
def get_profile(current_user: User = Depends(get_current_user)) -> UserMeResponse:
    """View the current authenticated user's profile, roles, and status."""
    return build_user_me(current_user)


@router.patch("", response_model=UserMeResponse)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserMeResponse:
    """Update allowed self-service profile fields (full_name only)."""
    current_user.full_name = payload.full_name
    db.commit()
    db.refresh(current_user)
    return build_user_me(current_user)
