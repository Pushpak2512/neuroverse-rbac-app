from collections.abc import Callable
from email.message import EmailMessage
import logging
import smtplib

from app.core.config import Settings

logger = logging.getLogger(__name__)

EmailSender = Callable[[str, str, Settings], None]


def send_password_reset_email(to_email: str, reset_link: str, settings: Settings) -> None:
    """Send password reset link via SMTP (STARTTLS on 587 or SSL on 465)."""
    smtp_user = settings.SMTP_USER.strip()
    smtp_password = settings.SMTP_PASSWORD
    sender = settings.SMTP_FROM.strip() or smtp_user

    if not smtp_user or not smtp_password or smtp_user.startswith("your-"):
        logger.warning("SMTP credentials are not configured; skipping email send.")
        return

    msg = EmailMessage()
    msg["Subject"] = "Reset your NeuroVerse RBAC password"
    msg["From"] = sender
    msg["To"] = to_email
    msg.set_content(
        "Hello,\n\n"
        "We received a request to reset your NeuroVerse RBAC Portal password.\n"
        f"Click the link below to set a new password (expires in {settings.RESET_TOKEN_EXPIRE_MINUTES} minutes):\n\n"
        f"{reset_link}\n\n"
        "If you did not request this, you can safely ignore this email.\n"
    )
    msg.add_alternative(
        f"""
        <html>
          <body style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5;">
            <h2>Reset your password</h2>
            <p>We received a request to reset your NeuroVerse RBAC Portal password.</p>
            <p>
              <a href="{reset_link}"
                 style="display:inline-block;padding:10px 18px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">
                Reset Password
              </a>
            </p>
            <p style="font-size:13px;color:#475569;">
              This single-use link expires in {settings.RESET_TOKEN_EXPIRE_MINUTES} minutes.<br />
              If you did not request this, you can ignore this email.
            </p>
          </body>
        </html>
        """,
        subtype="html",
    )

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
