import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import hash_password, verify_password
from app.db.seed import seed_database
from app.models.permission import Permission
from app.models.role import Role
from app.models.user import User


def test_password_hash_and_verify() -> None:
    hashed = hash_password("StrongPass123!")
    assert hashed != "StrongPass123!"
    assert verify_password("StrongPass123!", hashed) is True
    assert verify_password("WrongPass123!", hashed) is False


def test_seed_database_is_idempotent(db_session: Session, test_settings: Settings) -> None:
    first = seed_database(db_session, test_settings)
    assert first.roles_created == 5
    assert first.permissions_created == 21
    assert first.users_created == 5

    second = seed_database(db_session, test_settings)
    assert second.roles_created == 0
    assert second.permissions_created == 0
    assert second.users_created == 0

    assert db_session.scalar(select(func.count()).select_from(Role)) == 5
    assert db_session.scalar(select(func.count()).select_from(Permission)) == 21
    assert db_session.scalar(select(func.count()).select_from(User)) == 5

    super_admin = db_session.scalar(
        select(User).where(User.email == test_settings.SUPER_ADMIN_EMAIL)
    )
    assert super_admin is not None
    assert [r.name for r in super_admin.roles] == ["Super Admin"]
    assert len(super_admin.roles[0].permissions) == 21


def test_seed_requires_env_credentials(db_session: Session) -> None:
    bad_settings = Settings(DATABASE_URL="sqlite://", SUPER_ADMIN_EMAIL="", SUPER_ADMIN_PASSWORD="")
    with pytest.raises(ValueError):
        seed_database(db_session, bad_settings)


def test_user_status_check_and_unique_email(seeded_db: Session) -> None:
    duplicate = User(
        full_name="Dup User",
        email="user@neuroverse.local",
        password_hash=hash_password("DemoUser123!"),
        status="active",
    )
    seeded_db.add(duplicate)
    with pytest.raises(IntegrityError):
        seeded_db.commit()
    seeded_db.rollback()

    bad_status = User(
        full_name="Bad Status",
        email="badstatus@neuroverse.local",
        password_hash=hash_password("DemoUser123!"),
        status="deleted_invalid",
    )
    seeded_db.add(bad_status)
    with pytest.raises(IntegrityError):
        seeded_db.commit()
    seeded_db.rollback()
