from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.email import send_password_reset_email
from app.core.security import hash_token
from app.models.password_reset import PasswordReset
from app.models.refresh_token import RefreshToken
from app.models.user import User


def _extract_token(reset_link: str) -> str:
    query = parse_qs(urlparse(reset_link).query)
    return query["token"][0]


def test_scenario_6_forgot_and_reset_password_flow(
    client: TestClient,
    seeded_db: Session,
    test_settings: Settings,
    captured_emails: list[tuple[str, str]],
) -> None:
    # Existing user logs in first so we can verify active refresh tokens get revoked on reset
    login_before = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": test_settings.DEMO_USER_PASSWORD},
    )
    assert login_before.status_code == 200
    old_refresh = login_before.cookies.get("refresh_token")
    assert old_refresh is not None

    # Unknown email returns exact same 200 message without sending email
    unknown_res = client.post(
        "/api/auth/forgot-password",
        json={"email": "unknown@neuroverse.dev"},
    )
    known_res = client.post(
        "/api/auth/forgot-password",
        json={"email": "USER@neuroverse.dev"},
    )
    assert unknown_res.status_code == 200
    assert known_res.status_code == 200
    assert unknown_res.json()["message"] == known_res.json()["message"]
    assert len(captured_emails) == 1
    assert captured_emails[0][0] == "user@neuroverse.dev"

    raw_token = _extract_token(captured_emails[0][1])
    reset_row = seeded_db.scalar(
        select(PasswordReset).where(PasswordReset.token_hash == hash_token(raw_token))
    )
    assert reset_row is not None
    assert reset_row.token_hash != raw_token
    assert reset_row.used_at is None
    assert test_settings.RESET_TOKEN_EXPIRE_MINUTES == 10
    ttl_seconds = (reset_row.expires_at - reset_row.created_at).total_seconds()
    assert 590 <= ttl_seconds <= 610

    reset_res = client.post(
        "/api/auth/reset-password",
        json={
            "token": raw_token,
            "new_password": "BrandNewPassword1!",
            "confirm_password": "BrandNewPassword1!",
        },
    )
    assert reset_res.status_code == 200

    # Old password no longer works; new password works
    old_pw_login = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": test_settings.DEMO_USER_PASSWORD},
    )
    assert old_pw_login.status_code == 401

    new_pw_login = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": "BrandNewPassword1!"},
    )
    assert new_pw_login.status_code == 200

    # Refresh token issued before reset was revoked
    old_refresh_row = seeded_db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == hash_token(old_refresh))
    )
    assert old_refresh_row is not None
    assert old_refresh_row.revoked_at is not None


def test_scenario_7_reject_expired_invalid_and_reused_reset_tokens(
    client: TestClient,
    seeded_db: Session,
    captured_emails: list[tuple[str, str]],
) -> None:
    # Invalid random token rejected
    invalid_res = client.post(
        "/api/auth/reset-password",
        json={
            "token": "completely-invalid-token",
            "new_password": "ValidPassword1!",
            "confirm_password": "ValidPassword1!",
        },
    )
    assert invalid_res.status_code == 400

    # Request reset link #1 then #2 -> #1 is invalidated when #2 is issued
    client.post("/api/auth/forgot-password", json={"email": "employee@neuroverse.dev"})
    client.post("/api/auth/forgot-password", json={"email": "employee@neuroverse.dev"})
    assert len(captured_emails) == 2
    token_1 = _extract_token(captured_emails[0][1])
    token_2 = _extract_token(captured_emails[1][1])

    reuse_old = client.post(
        "/api/auth/reset-password",
        json={
            "token": token_1,
            "new_password": "ValidPassword1!",
            "confirm_password": "ValidPassword1!",
        },
    )
    assert reuse_old.status_code == 400

    # Use token #2 once -> succeeds, second attempt -> rejected
    use_two = client.post(
        "/api/auth/reset-password",
        json={
            "token": token_2,
            "new_password": "ValidPassword1!",
            "confirm_password": "ValidPassword1!",
        },
    )
    assert use_two.status_code == 200

    reuse_two = client.post(
        "/api/auth/reset-password",
        json={
            "token": token_2,
            "new_password": "AnotherValidPassword1!",
            "confirm_password": "AnotherValidPassword1!",
        },
    )
    assert reuse_two.status_code == 400

    # Expired token rejected
    client.post("/api/auth/forgot-password", json={"email": "employee@neuroverse.dev"})
    token_3 = _extract_token(captured_emails[2][1])
    row_3 = seeded_db.scalar(
        select(PasswordReset).where(PasswordReset.token_hash == hash_token(token_3))
    )
    assert row_3 is not None
    row_3.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    seeded_db.commit()

    expired_res = client.post(
        "/api/auth/reset-password",
        json={
            "token": token_3,
            "new_password": "ExpiredCasePassword1!",
            "confirm_password": "ExpiredCasePassword1!",
        },
    )
    assert expired_res.status_code == 400


def test_change_password_requires_current_password(
    client: TestClient, test_settings: Settings
) -> None:
    login_res = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": test_settings.DEMO_USER_PASSWORD},
    )
    headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

    wrong_current = client.post(
        "/api/auth/change-password",
        headers=headers,
        json={
            "current_password": "WrongCurrent1!",
            "new_password": "UpdatedPassword1!",
            "confirm_password": "UpdatedPassword1!",
        },
    )
    assert wrong_current.status_code == 400

    ok_res = client.post(
        "/api/auth/change-password",
        headers=headers,
        json={
            "current_password": test_settings.DEMO_USER_PASSWORD,
            "new_password": "UpdatedPassword1!",
            "confirm_password": "UpdatedPassword1!",
        },
    )
    assert ok_res.status_code == 200

    new_login = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": "UpdatedPassword1!"},
    )
    assert new_login.status_code == 200


def test_rate_limiting_on_login_and_password_reset(client: TestClient) -> None:
    for _ in range(5):
        res = client.post("/api/auth/forgot-password", json={"email": "user@neuroverse.dev"})
        assert res.status_code == 200
    limited_forgot = client.post(
        "/api/auth/forgot-password", json={"email": "user@neuroverse.dev"}
    )
    assert limited_forgot.status_code == 429

    for _ in range(5):
        res = client.post(
            "/api/auth/reset-password",
            json={
                "token": "bad-token",
                "new_password": "ValidPassword1!",
                "confirm_password": "ValidPassword1!",
            },
        )
        assert res.status_code == 400
    limited_reset = client.post(
        "/api/auth/reset-password",
        json={
            "token": "bad-token",
            "new_password": "ValidPassword1!",
            "confirm_password": "ValidPassword1!",
        },
    )
    assert limited_reset.status_code == 429

    for _ in range(10):
        res = client.post(
            "/api/auth/login",
            json={"email": "user@neuroverse.dev", "password": "WrongPassword1!"},
        )
        assert res.status_code == 401
    limited_login = client.post(
        "/api/auth/login",
        json={"email": "user@neuroverse.dev", "password": "WrongPassword1!"},
    )
    assert limited_login.status_code == 429


def test_suspended_user_forgot_password_reveals_nothing(
    client: TestClient,
    seeded_db: Session,
    captured_emails: list[tuple[str, str]],
) -> None:
    user = seeded_db.scalar(select(User).where(User.email == "user@neuroverse.dev"))
    assert user is not None
    user.status = "suspended"
    seeded_db.commit()

    res = client.post("/api/auth/forgot-password", json={"email": "user@neuroverse.dev"})
    assert res.status_code == 200
    assert len(captured_emails) == 0


def test_smtp_email_builder_uses_starttls(monkeypatch) -> None:
    sent: list[tuple[str, str]] = []

    class FakeSMTP:
        def __init__(self, host: str, port: int, timeout: int = 15) -> None:
            self.host = host
            self.port = port

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def ehlo(self) -> None:
            pass

        def starttls(self) -> None:
            sent.append(("starttls", "ok"))

        def login(self, user: str, _pw: str) -> None:
            sent.append(("login", user))

        def send_message(self, msg) -> None:
            sent.append(("to", msg["To"]))

    monkeypatch.setattr("app.core.email.smtplib.SMTP", FakeSMTP)
    cfg = Settings(
        DATABASE_URL="sqlite://",
        SMTP_HOST="smtp.gmail.com",
        SMTP_PORT=587,
        SMTP_USER="sender@gmail.com",
        SMTP_PASSWORD="app-password",
        SMTP_FROM="sender@gmail.com",
    )
    send_password_reset_email("alice@example.com", "https://app.test/reset?token=abc", cfg)
    assert ("starttls", "ok") in sent
    assert ("login", "sender@gmail.com") in sent
    assert ("to", "alice@example.com") in sent


def test_brevo_https_api_sender(monkeypatch) -> None:
    captured: list[dict] = []

    class FakeResponse:
        def raise_for_status(self) -> None:
            pass

    def fake_post(url: str, headers: dict, json: dict, timeout: float) -> FakeResponse:
        captured.append({"url": url, "headers": headers, "json": json, "timeout": timeout})
        return FakeResponse()

    monkeypatch.setattr("app.core.email.httpx.post", fake_post)
    cfg = Settings(
        DATABASE_URL="sqlite://",
        BREVO_API_KEY="xkeysib-test-key",
        SMTP_FROM="sender@example.com",
    )
    send_password_reset_email("alice@example.com", "https://app.test/reset?token=xyz", cfg)
    assert len(captured) == 1
    assert captured[0]["url"] == "https://api.brevo.com/v3/smtp/email"
    assert captured[0]["headers"]["api-key"] == "xkeysib-test-key"
    assert captured[0]["json"]["sender"]["email"] == "sender@example.com"
    assert captured[0]["json"]["to"] == [{"email": "alice@example.com"}]
    assert "expires in 10 minutes" in captured[0]["json"]["textContent"]
    assert "expires in 10 minutes" in captured[0]["json"]["htmlContent"]


def test_validate_reset_token_endpoint(
    client: TestClient,
    seeded_db: Session,
    captured_emails: list[tuple[str, str]],
) -> None:
    assert client.get("/api/auth/reset-password/validate?token=").status_code == 400
    assert client.get("/api/auth/reset-password/validate?token=bad-token").status_code == 400

    client.post("/api/auth/forgot-password", json={"email": "user@neuroverse.dev"})
    raw_token = _extract_token(captured_emails[0][1])

    valid_res = client.get(f"/api/auth/reset-password/validate?token={raw_token}")
    assert valid_res.status_code == 200
    assert valid_res.json()["valid"] is True
    assert 580 <= valid_res.json()["remaining_seconds"] <= 600

    # After using token, validate endpoint immediately rejects it as already used
    use_res = client.post(
        "/api/auth/reset-password",
        json={
            "token": raw_token,
            "new_password": "ResetCheckPassword1!",
            "confirm_password": "ResetCheckPassword1!",
        },
    )
    assert use_res.status_code == 200

    used_check = client.get(f"/api/auth/reset-password/validate?token={raw_token}")
    assert used_check.status_code == 400
    assert "already been used" in used_check.json()["detail"].lower()

    # Expired token fails pre-validation too
    client.post("/api/auth/forgot-password", json={"email": "user@neuroverse.dev"})
    raw_token_2 = _extract_token(captured_emails[1][1])
    row = seeded_db.scalar(
        select(PasswordReset).where(PasswordReset.token_hash == hash_token(raw_token_2))
    )
    assert row is not None
    row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    seeded_db.commit()

    expired_check = client.get(f"/api/auth/reset-password/validate?token={raw_token_2}")
    assert expired_check.status_code == 400
    assert "expired" in expired_check.json()["detail"].lower()
