from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import create_access_token, hash_token
from app.models.refresh_token import RefreshToken
from app.models.user import User


def _login_headers(client: TestClient, email: str, password: str) -> dict[str, str]:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_scenario_1_register_new_user_successfully(client: TestClient) -> None:
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Alice Student",
            "email": "Alice.Student@Example.com",
            "password": "StrongPassword1!",
            "confirm_password": "StrongPassword1!",
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["user"]["email"] == "alice.student@example.com"
    assert body["user"]["status"] == "active"
    assert body["user"]["roles"] == ["User"]
    assert "dashboard.user" in body["user"]["permissions"]


def test_scenario_2_prevent_duplicate_email_registration(client: TestClient) -> None:
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Duplicate User",
            "email": "USER@neuroverse.dev",
            "password": "StrongPassword1!",
            "confirm_password": "StrongPassword1!",
        },
    )
    assert res.status_code == 409
    assert "already exists" in res.json()["detail"].lower()


def test_scenario_3_login_returns_role_and_permissions(
    client: TestClient, test_settings: Settings
) -> None:
    res = client.post(
        "/api/auth/login",
        json={"email": "manager@neuroverse.dev", "password": test_settings.DEMO_USER_PASSWORD},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["token_type"] == "bearer"
    assert data["user"]["roles"] == ["Manager"]
    assert "dashboard.manager" in data["user"]["permissions"]
    assert "refresh_token" in res.cookies

    set_cookie = res.headers.get("set-cookie", "").lower()
    assert "httponly" in set_cookie
    assert "samesite=lax" in set_cookie


def test_scenario_4_reject_invalid_credentials_generically(
    client: TestClient, test_settings: Settings
) -> None:
    bad_pw = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": "WrongPassword1!"},
    )
    unknown_email = client.post(
        "/api/auth/login",
        json={"email": "nobody@neuroverse.dev", "password": test_settings.DEMO_USER_PASSWORD},
    )
    assert bad_pw.status_code == 401
    assert unknown_email.status_code == 401
    assert bad_pw.json()["detail"] == unknown_email.json()["detail"]


def test_scenario_5_reject_invalid_registration_inputs(client: TestClient) -> None:
    weak_pw = client.post(
        "/api/auth/register",
        json={
            "full_name": "Bob",
            "email": "bob@example.com",
            "password": "weak",
            "confirm_password": "weak",
        },
    )
    mismatch = client.post(
        "/api/auth/register",
        json={
            "full_name": "Bob",
            "email": "bob@example.com",
            "password": "StrongPassword1!",
            "confirm_password": "DifferentPassword1!",
        },
    )
    bad_email = client.post(
        "/api/auth/register",
        json={
            "full_name": "Bob",
            "email": "not-an-email",
            "password": "StrongPassword1!",
            "confirm_password": "StrongPassword1!",
        },
    )
    assert weak_pw.status_code == 422
    assert mismatch.status_code == 422
    assert bad_email.status_code == 422


def test_scenario_8_refresh_restores_session_and_rotates_token(
    client: TestClient, seeded_db: Session, test_settings: Settings
) -> None:
    login_res = client.post(
        "/api/auth/login",
        json={"email": "employee@neuroverse.dev", "password": test_settings.DEMO_USER_PASSWORD},
    )
    assert login_res.status_code == 200
    old_cookie = login_res.cookies.get("refresh_token")
    assert old_cookie is not None

    refresh_res = client.post("/api/auth/refresh")
    assert refresh_res.status_code == 200
    new_cookie = refresh_res.cookies.get("refresh_token")
    assert new_cookie is not None
    assert new_cookie != old_cookie
    assert refresh_res.json()["user"]["roles"] == ["Employee"]

    # Reusing the rotated-out old cookie triggers reuse detection and revokes sessions
    reuse_res = client.post("/api/auth/refresh", cookies={"refresh_token": old_cookie})
    assert reuse_res.status_code == 401

    old_row = seeded_db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == hash_token(old_cookie))
    )
    assert old_row is not None
    assert old_row.revoked_at is not None


def test_scenario_9_unauthenticated_access_returns_401(
    client: TestClient, seeded_db: Session, test_settings: Settings
) -> None:
    no_auth = client.get("/api/auth/me")
    assert no_auth.status_code == 401

    bad_token = client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert bad_token.status_code == 401

    user = seeded_db.scalar(select(User).where(User.email == "user@neuroverse.dev"))
    assert user is not None
    expired_jwt = create_access_token(
        user_id=user.id,
        expires_minutes=-1,
        secret_key=test_settings.JWT_SECRET_KEY,
    )
    expired_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_jwt}"})
    assert expired_res.status_code == 401


def test_scenario_14_block_inactive_and_suspended_users_login_and_active_session(
    client: TestClient, seeded_db: Session, test_settings: Settings
) -> None:
    # Log in while active
    headers = _login_headers(client, "user@neuroverse.dev", test_settings.DEMO_USER_PASSWORD)
    me_active = client.get("/api/auth/me", headers=headers)
    assert me_active.status_code == 200

    # Suspend user mid-session -> active access token AND refresh cookie immediately blocked
    user = seeded_db.scalar(select(User).where(User.email == "user@neuroverse.dev"))
    assert user is not None
    user.status = "suspended"
    seeded_db.commit()

    me_suspended = client.get("/api/auth/me", headers=headers)
    assert me_suspended.status_code == 403

    refresh_suspended = client.post("/api/auth/refresh")
    assert refresh_suspended.status_code == 403

    login_suspended = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": test_settings.DEMO_USER_PASSWORD},
    )
    assert login_suspended.status_code == 403

    # Inactive user also blocked from login
    user.status = "inactive"
    seeded_db.commit()
    login_inactive = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": test_settings.DEMO_USER_PASSWORD},
    )
    assert login_inactive.status_code == 403


def test_scenario_16_logout_invalidates_refresh_session(
    client: TestClient, seeded_db: Session, test_settings: Settings
) -> None:
    login_res = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": test_settings.DEMO_USER_PASSWORD},
    )
    assert login_res.status_code == 200
    saved_cookie = login_res.cookies.get("refresh_token")
    assert saved_cookie is not None

    logout_res = client.post("/api/auth/logout")
    assert logout_res.status_code == 200

    # Subsequent refresh fails even if caller replays the old cookie
    refresh_after = client.post("/api/auth/refresh")
    assert refresh_after.status_code == 401

    replay_after = client.post("/api/auth/refresh", cookies={"refresh_token": saved_cookie})
    assert replay_after.status_code == 401

    token_row = seeded_db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == hash_token(saved_cookie))
    )
    assert token_row is not None
    assert token_row.revoked_at is not None


def test_expired_refresh_token_is_rejected(
    client: TestClient, seeded_db: Session, test_settings: Settings
) -> None:
    login_res = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": test_settings.DEMO_USER_PASSWORD},
    )
    cookie_val = login_res.cookies.get("refresh_token")
    assert cookie_val is not None

    row = seeded_db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == hash_token(cookie_val))
    )
    assert row is not None
    row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    seeded_db.commit()

    res = client.post("/api/auth/refresh")
    assert res.status_code == 401
