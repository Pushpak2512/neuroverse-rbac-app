from datetime import datetime
import re
import uuid

from pydantic import BaseModel, ConfigDict, field_validator

PERMISSION_CODE_RE = re.compile(r"^[a-z][a-z0-9_.-]{1,98}[a-z0-9]$")


class PermissionResponse(BaseModel):
    """Serialized permission item."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    description: str | None
    is_system: bool
    created_at: datetime


class PermissionCreateRequest(BaseModel):
    """Payload to create a new custom permission."""

    code: str
    description: str | None = None

    @field_validator("code")
    @classmethod
    def validate_code(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not PERMISSION_CODE_RE.match(cleaned):
            raise ValueError(
                "Permission code must be 3-100 lowercase chars (letters, digits, '.', '_', '-')."
            )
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


class PermissionUpdateRequest(BaseModel):
    """Payload to update a permission's code (custom only) or description."""

    code: str | None = None
    description: str | None = None

    @field_validator("code")
    @classmethod
    def validate_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().lower()
        if not PERMISSION_CODE_RE.match(cleaned):
            raise ValueError(
                "Permission code must be 3-100 lowercase chars (letters, digits, '.', '_', '-')."
            )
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
