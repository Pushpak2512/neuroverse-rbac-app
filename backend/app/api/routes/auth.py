from datetime import datetime, timedelta, timezone
import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.deps import build_user_me, get_current_user
from app.core.config import Settings, get_settings
from app.core.email import EmailSender, get_email_sender
from app.core.rate_limit import limiter
from app.core.security import (
    as_utc,
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.db.session import get_db
from app.models.password_reset import PasswordReset
from app.models.refresh_token import RefreshToken
from app.models.role import Role
from app.models.user import User
from app.schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
    ResetTokenValidationResponse,
    TokenResponse,
    UserMeResponse,
)
from app.schemas.common import MessageResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

REFRESH_COOKIE_NAME = "refresh_token"
REFRESH_COOKIE_PATH = "/api/auth"


def _set_refresh_cookie(response: Response, raw_token: str, settings: Settings) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        path=REFRESH_COOKIE_PATH,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )


def _clear_refresh_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        path=REFRESH_COOKIE_PATH,
    )


def _issue_tokens(
    db: Session,
    user: User,
    response: Response,
    settings: Settings,
) -> TokenResponse:
    """Create access JWT + persisted hashed refresh token and set HttpOnly cookie."""
    raw_refresh = generate_opaque_token()
    now = datetime.now(timezone.utc)
    refresh_row = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(raw_refresh),
        expires_at=now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    db.add(refresh_row)
    db.commit()

    _set_refresh_cookie(response, raw_refresh, settings)
    access_token = create_access_token(
        user_id=user.id,
        expires_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        secret_key=settings.JWT_SECRET_KEY,
    )
    return TokenResponse(
        access_token=access_token,
        user=build_user_me(user),
    )


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
) -> RegisterResponse:
    """Register a new active user with the default 'User' role."""
    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    default_role = db.scalar(select(Role).where(Role.name == "User"))
    if default_role is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Default role is not configured. Run database seed.",
        )

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        status="active",
    )
    user.roles.append(default_role)
    db.add(user)
    db.commit()
    db.refresh(user)

    return RegisterResponse(
        message="Registration successful. You can now log in.",
        user=build_user_me(user),
    )


@router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")
def login(
    request: Request,
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    """Authenticate credentials, block inactive/suspended users, and issue tokens."""
    user = db.scalar(
        select(User).where(User.email == payload.email, User.deleted_at.is_(None))
    )
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if user.status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Your account is {user.status}. Please contact an administrator.",
        )

    return _issue_tokens(db, user, response, settings)


@router.post("/refresh", response_model=TokenResponse)
def refresh_session(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    """Rotate HttpOnly refresh cookie and return a fresh access JWT."""
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    if not raw_refresh:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token missing.",
        )

    token_row = db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw_refresh))
    )
    if token_row is None:
        _clear_refresh_cookie(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token.",
        )

    now = datetime.now(timezone.utc)
    if token_row.revoked_at is not None:
        # If an already-rotated token is reused, revoke all active sessions for that user
        if token_row.replaced_by_id is not None:
            db.execute(
                update(RefreshToken)
                .where(
                    RefreshToken.user_id == token_row.user_id,
                    RefreshToken.revoked_at.is_(None),
                )
                .values(revoked_at=now)
            )
            db.commit()
        _clear_refresh_cookie(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has been revoked.",
        )

    if as_utc(token_row.expires_at) <= now:
        _clear_refresh_cookie(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token expired. Please log in again.",
        )

    user = db.scalar(
        select(User).where(User.id == token_row.user_id, User.deleted_at.is_(None))
    )
    if user is None:
        _clear_refresh_cookie(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )

    if user.status != "active":
        token_row.revoked_at = now
        db.commit()
        _clear_refresh_cookie(response, settings)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account is {user.status}. Access denied.",
        )

    # Rotate: issue a brand-new refresh token and mark the old one replaced
    new_raw_refresh = generate_opaque_token()
    new_row = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(new_raw_refresh),
        expires_at=now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    db.add(new_row)
    db.flush()

    token_row.revoked_at = now
    token_row.replaced_by_id = new_row.id
    db.commit()

    _set_refresh_cookie(response, new_raw_refresh, settings)
    access_token = create_access_token(
        user_id=user.id,
        expires_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        secret_key=settings.JWT_SECRET_KEY,
    )
    return TokenResponse(
        access_token=access_token,
        user=build_user_me(user),
    )


@router.post("/logout", response_model=MessageResponse)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Revoke current refresh token in DB and clear the HttpOnly refresh cookie."""
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    if raw_refresh:
        token_row = db.scalar(
            select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw_refresh))
        )
        if token_row is not None and token_row.revoked_at is None:
            token_row.revoked_at = datetime.now(timezone.utc)
            db.commit()

    _clear_refresh_cookie(response, settings)
    return MessageResponse(message="Logged out successfully.")


@router.get("/me", response_model=UserMeResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserMeResponse:
    """Return the authenticated active user's profile, roles, and permissions."""
    return build_user_me(current_user)


@router.post("/forgot-password", response_model=MessageResponse)
@limiter.limit("5/minute")
def forgot_password(
    request: Request,
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    email_sender: EmailSender = Depends(get_email_sender),
) -> MessageResponse:
    """Create a 10-min single-use reset token and email it without revealing account existence."""
    generic_message = (
        "If an account with that email exists, a password reset link has been sent."
    )
    user = db.scalar(
        select(User).where(User.email == payload.email, User.deleted_at.is_(None))
    )
    if user is None or user.status != "active":
        return MessageResponse(message=generic_message)

    now = datetime.now(timezone.utc)
    # Invalidate any older unused reset tokens for this user so only the latest link is active
    db.execute(
        update(PasswordReset)
        .where(PasswordReset.user_id == user.id, PasswordReset.used_at.is_(None))
        .values(used_at=now)
    )

    raw_token = generate_opaque_token()
    reset_row = PasswordReset(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        expires_at=now + timedelta(minutes=settings.RESET_TOKEN_EXPIRE_MINUTES),
    )
    db.add(reset_row)
    db.commit()

    reset_link = f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={raw_token}"
    try:
        email_sender(user.email, reset_link, settings)
    except Exception:
        # Never leak delivery errors or account existence in the HTTP response
        logger.exception("Failed to send password reset email.")

    return MessageResponse(message=generic_message)


def _get_valid_password_reset(db: Session, raw_token: str) -> tuple[PasswordReset, User]:
    """Validate a raw password-reset token and return its active DB row and user."""
    cleaned = raw_token.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reset token is missing.",
        )

    reset_row = db.scalar(
        select(PasswordReset).where(PasswordReset.token_hash == hash_token(cleaned))
    )
    if reset_row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    if reset_row.used_at is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset token has already been used.",
        )

    now = datetime.now(timezone.utc)
    if as_utc(reset_row.expires_at) <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset token has expired.",
        )

    user = db.scalar(
        select(User).where(User.id == reset_row.user_id, User.deleted_at.is_(None))
    )
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )
    if user.status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account is {user.status}. Cannot reset password.",
        )

    return reset_row, user


@router.get("/reset-password/validate", response_model=ResetTokenValidationResponse)
@limiter.limit("20/minute")
def validate_reset_token(
    request: Request,
    token: str = Query(default="", max_length=256),
    db: Session = Depends(get_db),
) -> ResetTokenValidationResponse:
    """Pre-validate a password reset token when opening the Reset Password page."""
    reset_row, _user = _get_valid_password_reset(db, token)
    expires_utc = as_utc(reset_row.expires_at)
    remaining = max(0, int((expires_utc - datetime.now(timezone.utc)).total_seconds()))
    return ResetTokenValidationResponse(
        valid=True,
        message="Reset token is valid.",
        expires_at=expires_utc,
        remaining_seconds=remaining,
    )


@router.post("/reset-password", response_model=MessageResponse)
@limiter.limit("5/minute")
def reset_password(
    request: Request,
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Validate single-use reset token, update password, and revoke active refresh sessions."""
    reset_row, user = _get_valid_password_reset(db, payload.token)
    now = datetime.now(timezone.utc)

    user.password_hash = hash_password(payload.new_password)
    reset_row.used_at = now
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    db.commit()

    return MessageResponse(message="Password has been reset successfully. You can now log in.")


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Allow an authenticated active user to change their password after verifying the old one."""
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password.",
        )

    current_user.password_hash = hash_password(payload.new_password)
    db.commit()
    return MessageResponse(message="Password changed successfully.")
