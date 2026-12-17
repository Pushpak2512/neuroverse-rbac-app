from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, EmailStr, field_validator

from app.core.security import validate_password_strength
from app.schemas.role import RoleSummaryResponse

AccountStatus = Literal["active", "inactive", "suspended"]


class UserResponse(BaseModel):
    """User record returned by user-management endpoints."""

    id: uuid.UUID
    full_name: str
    email: str
    status: str
    department: str | None
    roles: list[RoleSummaryResponse]
    created_at: datetime
    updated_at: datetime


class UserCreateRequest(BaseModel):
    """Payload for authorized admins/managers to create a user."""

    full_name: str
    email: EmailStr
    password: str
    status: AccountStatus = "active"
    department: str | None = None
    role_ids: list[uuid.UUID]

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2 or len(cleaned) > 120:
            raise ValueError("Full name must be between 2 and 120 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return validate_password_strength(value)

    @field_validator("department")
    @classmethod
    def normalize_department(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) > 100:
            raise ValueError("Department must be at most 100 characters.")
        return cleaned or None

    @field_validator("role_ids")
    @classmethod
    def validate_role_ids_non_empty(cls, value: list[uuid.UUID]) -> list[uuid.UUID]:
        if not value:
            raise ValueError("At least one role must be assigned.")
        return list(dict.fromkeys(value))


class UserUpdateRequest(BaseModel):
    """Payload to update a user's profile fields (roles/status use dedicated endpoints)."""

    full_name: str | None = None
    email: EmailStr | None = None
    department: str | None = None

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2 or len(cleaned) > 120:
            raise ValueError("Full name must be between 2 and 120 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr | None) -> str | None:
        if value is None:
            return None
        return str(value).strip().lower()

    @field_validator("department")
    @classmethod
    def normalize_department(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) > 100:
            raise ValueError("Department must be at most 100 characters.")
        return cleaned or None


class UserStatusUpdateRequest(BaseModel):
    """Payload to activate, deactivate, or suspend a user account."""

    status: AccountStatus


class UserRolesUpdateRequest(BaseModel):
    """Payload to replace a user's assigned roles."""

    role_ids: list[uuid.UUID]

    @field_validator("role_ids")
    @classmethod
    def validate_role_ids_non_empty(cls, value: list[uuid.UUID]) -> list[uuid.UUID]:
        if not value:
            raise ValueError("At least one role must be assigned.")
        return list(dict.fromkeys(value))


class ProfileUpdateRequest(BaseModel):
    """Self-service profile update: extra fields (role, status, department) are forbidden."""

    model_config = ConfigDict(extra="forbid")

    full_name: str

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2 or len(cleaned) > 120:
            raise ValueError("Full name must be between 2 and 120 characters.")
        return cleaned
