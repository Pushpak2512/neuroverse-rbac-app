from datetime import datetime
import uuid

from pydantic import BaseModel, EmailStr, field_validator, model_validator

from app.core.security import validate_password_strength


class RegisterRequest(BaseModel):
    """Payload for self-registration."""

    full_name: str
    email: EmailStr
    password: str
    confirm_password: str

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        if len(cleaned) > 120:
            raise ValueError("Full name must be at most 120 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return validate_password_strength(value)

    @model_validator(mode="after")
    def validate_passwords_match(self) -> "RegisterRequest":
        if self.password != self.confirm_password:
            raise ValueError("Password and confirm password do not match.")
        return self


class LoginRequest(BaseModel):
    """Payload for email/password login."""

    email: EmailStr
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def validate_non_empty_password(cls, value: str) -> str:
        if not value:
            raise ValueError("Password is required.")
        if len(value) > 128:
            raise ValueError("Password is too long.")
        return value


class ForgotPasswordRequest(BaseModel):
    """Payload requesting a password reset email."""

    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class ResetPasswordRequest(BaseModel):
    """Payload to reset password using a single-use email token."""

    token: str
    new_password: str
    confirm_password: str

    @field_validator("token")
    @classmethod
    def validate_token_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Reset token is required.")
        return cleaned

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        return validate_password_strength(value)

    @model_validator(mode="after")
    def validate_passwords_match(self) -> "ResetPasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("New password and confirm password do not match.")
        return self


class ChangePasswordRequest(BaseModel):
    """Payload for an authenticated user changing their own password."""

    current_password: str
    new_password: str
    confirm_password: str

    @field_validator("current_password")
    @classmethod
    def validate_current_password(cls, value: str) -> str:
        if not value:
            raise ValueError("Current password is required.")
        return value

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        return validate_password_strength(value)

    @model_validator(mode="after")
    def validate_passwords_match(self) -> "ChangePasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("New password and confirm password do not match.")
        return self


class UserMeResponse(BaseModel):
    """Authenticated user representation including effective RBAC roles and permissions."""

    id: uuid.UUID
    full_name: str
    email: str
    status: str
    department: str | None
    roles: list[str]
    permissions: list[str]
    created_at: datetime


class RegisterResponse(BaseModel):
    """Response returned on successful user registration."""

    message: str
    user: UserMeResponse


class TokenResponse(BaseModel):
    """Access token response; refresh token is sent separately in an HttpOnly cookie."""

    access_token: str
    token_type: str = "bearer"
    user: UserMeResponse


class ResetTokenValidationResponse(BaseModel):
    """Response indicating whether a password reset token is still valid."""

    valid: bool
    message: str
    expires_at: datetime
    remaining_seconds: int
