from pwdlib import PasswordHash

# Argon2id via pwdlib (recommended by OWASP and FastAPI; avoids legacy passlib issues)
_password_hash = PasswordHash.recommended()


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hash.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    return _password_hash.verify(plain_password, password_hash)
