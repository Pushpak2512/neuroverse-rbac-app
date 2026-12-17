from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.core.config import Settings, get_settings
from app.db.base import Base
from app.db.seed import seed_database
from app.db.session import get_db
from app.main import app


@event.listens_for(Engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    # SQLite disables FK enforcement by default; turn it on for realistic constraint tests
    if dbapi_connection.__class__.__module__.startswith("sqlite3"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


@pytest.fixture()
def test_settings() -> Settings:
    return Settings(
        ENVIRONMENT="test",
        DATABASE_URL="sqlite://",
        JWT_SECRET_KEY="test-only-jwt-secret-key-at-least-32-chars",
        COOKIE_SECURE=False,
        SUPER_ADMIN_NAME="Test Super Admin",
        SUPER_ADMIN_EMAIL="superadmin@neuroverse.dev",
        SUPER_ADMIN_PASSWORD="SuperSecret123!",
        DEMO_USER_PASSWORD="DemoUser123!",
    )


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def seeded_db(db_session: Session, test_settings: Settings) -> Session:
    seed_database(db_session, test_settings)
    return db_session


@pytest.fixture()
def client(seeded_db: Session, test_settings: Settings) -> Generator[TestClient, None, None]:
    def _override_get_db() -> Generator[Session, None, None]:
        yield seeded_db

    def _override_get_settings() -> Settings:
        return test_settings

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_settings] = _override_get_settings
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
