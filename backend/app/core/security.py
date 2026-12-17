from datetime import datetime, timedelta, timezone
import hashlib
import secrets
import uuid

import jwt
from pwdlib import PasswordHash

from app.core.config import get_settings

# Argon2id via pwdlib (recommended by OWASP and FastAPI; avoids legacy passlib issues)
_password_hash = PasswordHash.recommended()
JWT_ALGORITHM = "HS256"


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hash.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    return _password_hash.verify(plain_password, password_hash)


def validate_password_strength(password: str) -> str:
    """Enforce strong password policy: 8+ chars with upper, lower, digit, and symbol."""
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(password) > 128:
        raise ValueError("Password must be at most 128 characters long.")
    if not any(ch.isupper() for ch in password):
        raise ValueError("Password must contain at least one uppercase letter.")
    if not any(ch.islower() for ch in password):
        raise ValueError("Password must contain at least one lowercase letter.")
    if not any(ch.isdigit() for ch in password):
        raise ValueError("Password must contain at least one digit.")
    if not any(not ch.isalnum() for ch in password):
        raise ValueError("Password must contain at least one special character.")
    return password


def generate_opaque_token() -> str:
    """Generate a cryptographically random URL-safe token for refresh/reset flows."""
    return secrets.token_urlsafe(48)


def hash_token(raw_token: str) -> str:
    """Hash a high-entropy token with SHA-256 before storing in the database."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def as_utc(dt: datetime) -> datetime:
    """Normalize naive datetimes (e.g. from SQLite) to UTC-aware datetimes."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def create_access_token(
    user_id: uuid.UUID,
    expires_minutes: int | None = None,
    secret_key: str | None = None,
) -> str:
    """Create a short-lived signed JWT access token identifying the user."""
    settings = get_settings()
    ttl_minutes = expires_minutes if expires_minutes is not None else settings.ACCESS_TOKEN_EXPIRE_MINUTES
    key = secret_key if secret_key is not None else settings.JWT_SECRET_KEY
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "type": "access",
        "jti": str(uuid.uuid4()),
        "iat": now,
        "exp": now + timedelta(minutes=ttl_minutes),
    }
    return jwt.encode(payload, key, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str, secret_key: str | None = None) -> dict:
    """Decode and validate an access JWT; raises jwt.PyJWTError on invalid/expired tokens."""
    settings = get_settings()
    key = secret_key if secret_key is not None else settings.JWT_SECRET_KEY
    payload = jwt.decode(token, key, algorithms=[JWT_ALGORITHM])
    if payload.get("type") != "access" or not payload.get("sub"):
        raise jwt.InvalidTokenError("Invalid token type or subject.")
    return payload
