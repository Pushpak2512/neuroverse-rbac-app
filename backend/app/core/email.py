from collections.abc import Callable
from email.message import EmailMessage
import logging
import smtplib

import httpx

from app.core.config import Settings

logger = logging.getLogger(__name__)

EmailSender = Callable[[str, str, Settings], None]
BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email"


def _build_reset_bodies(reset_link: str, expire_minutes: int) -> tuple[str, str]:
    text_body = (
        "Hello,\n\n"
        "We received a request to reset your NeuroVerse RBAC Portal password.\n"
        f"Click the link below to set a new password (expires in {expire_minutes} minutes):\n\n"
        f"{reset_link}\n\n"
        "If you did not request this, you can safely ignore this email.\n"
    )
    html_body = (
        f"<html><body style=\"font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5;\">"
        f"<h2>Reset your password</h2>"
        f"<p>We received a request to reset your NeuroVerse RBAC Portal password.</p>"
        f"<p><a href=\"{reset_link}\" "
        f"style=\"display:inline-block;padding:10px 18px;background:#4f46e5;color:#ffffff;"
        f"text-decoration:none;border-radius:6px;font-weight:600;\">Reset Password</a></p>"
        f"<p style=\"font-size:13px;color:#475569;\">"
        f"This single-use link expires in {expire_minutes} minutes.<br />"
        f"If you did not request this, you can ignore this email.</p>"
        f"</body></html>"
    )
    return text_body, html_body


def _send_via_brevo_api(
    to_email: str,
    sender_email: str,
    subject: str,
    text_body: str,
    html_body: str,
    api_key: str,
) -> None:
    """Send email over HTTPS (port 443), avoiding Render free-tier SMTP port blocks."""
    response = httpx.post(
        BREVO_SEND_URL,
        headers={
            "accept": "application/json",
            "api-key": api_key,
            "content-type": "application/json",
        },
        json={
            "sender": {"name": "NeuroVerse RBAC Portal", "email": sender_email},
            "to": [{"email": to_email}],
            "subject": subject,
            "textContent": text_body,
            "htmlContent": html_body,
        },
        timeout=15.0,
    )
    response.raise_for_status()


def send_password_reset_email(to_email: str, reset_link: str, settings: Settings) -> None:
    """Send password reset link via Brevo HTTPS API (when configured) or SMTP."""
    subject = "Reset your NeuroVerse RBAC password"
    text_body, html_body = _build_reset_bodies(reset_link, settings.RESET_TOKEN_EXPIRE_MINUTES)

    brevo_key = settings.BREVO_API_KEY.strip()
    smtp_user = settings.SMTP_USER.strip()
    smtp_from = settings.SMTP_FROM.strip()
    sender = smtp_from if smtp_from and not smtp_from.startswith("your-") else smtp_user

    if brevo_key:
        if not sender or sender.startswith("your-"):
            logger.warning("BREVO_API_KEY is set, but SMTP_FROM/SMTP_USER sender email is missing.")
            return
        _send_via_brevo_api(to_email, sender, subject, text_body, html_body, brevo_key)
        return

    smtp_password = settings.SMTP_PASSWORD
    if not smtp_user or not smtp_password or smtp_user.startswith("your-"):
        logger.warning("Email credentials are not configured; skipping email send.")
        return

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = sender
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    if settings.SMTP_PORT == 465:
        with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            server.login(smtp_user, smtp_password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(smtp_user, smtp_password)
            server.send_message(msg)


def get_email_sender() -> EmailSender:
    """FastAPI dependency returning the password-reset email sender callable."""
    return send_password_reset_email
