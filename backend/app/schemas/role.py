from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, field_validator

from app.schemas.permission import PermissionResponse


class RoleSummaryResponse(BaseModel):
    """Compact role view used inside user payloads."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    is_system: bool


class RoleResponse(BaseModel):
    """Full role details including assigned permissions and active user count."""

    id: uuid.UUID
    name: str
    description: str | None
    is_system: bool
    permissions: list[PermissionResponse]
    user_count: int
    created_at: datetime
    updated_at: datetime


class RoleCreateRequest(BaseModel):
    """Payload to create a new custom role with optional initial permissions."""

    name: str
    description: str | None = None
    permission_ids: list[uuid.UUID] = []

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2 or len(cleaned) > 50:
            raise ValueError("Role name must be between 2 and 50 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) > 255:
            raise ValueError("Description must be at most 255 characters.")
        return cleaned or None


class RoleUpdateRequest(BaseModel):
    """Payload to update role name or description."""

    name: str | None = None
    description: str | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2 or len(cleaned) > 50:
            raise ValueError("Role name must be between 2 and 50 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) > 255:
            raise ValueError("Description must be at most 255 characters.")
        return cleaned or None


class RolePermissionsUpdateRequest(BaseModel):
    """Payload to replace the permission set assigned to a role."""

    permission_ids: list[uuid.UUID]
