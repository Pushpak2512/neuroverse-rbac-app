import { useEffect, useState } from "react";
import { Clock, KeyRound } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { confirmPasswordReset, validatePasswordResetToken } from "../api/auth";
import { ApiError } from "../api/client";
import PasswordInput from "../components/PasswordInput";
import { formatCountdown, validateStrongPassword } from "../utils/validators";

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialToken = searchParams.get("token") ?? "";
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    token?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [checkingToken, setCheckingToken] = useState(Boolean(initialToken));
  const [tokenInvalidMessage, setTokenInvalidMessage] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (!initialToken) return;
    let active = true;
    setCheckingToken(true);
    validatePasswordResetToken(initialToken)
      .then((res) => {
        if (active) {
          setTokenInvalidMessage(null);
          setRemainingSeconds(res.remaining_seconds);
        }
      })
      .catch((err) => {
        if (active) {
          setTokenInvalidMessage(
            err instanceof ApiError
              ? err.detail
              : "Unable to validate reset link. Please request a new one."
          );
        }
      })
      .finally(() => {
        if (active) setCheckingToken(false);
      });
    return () => {
      active = false;
    };
  }, [initialToken]);

  useEffect(() => {
    if (remainingSeconds === null) return;
    if (remainingSeconds <= 0) {
      setTokenInvalidMessage("Password reset token has expired.");
      return;
    }
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          setTokenInvalidMessage("Password reset token has expired.");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [remainingSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    const tokenErr = token.trim() ? null : "Reset token is missing. Open the link from your email.";
    const pwErr = validateStrongPassword(newPassword);
    const confirmErr =
      confirmPassword !== newPassword ? "New password and confirm password do not match." : null;

    if (tokenErr || pwErr || confirmErr) {
      setFieldErrors({
        token: tokenErr ?? undefined,
        newPassword: pwErr ?? undefined,
        confirmPassword: confirmErr ?? undefined,
      });
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await confirmPasswordReset({
        token: token.trim(),
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      navigate("/login", {
        replace: true,
        state: { successMessage: res.message },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.detail);
      } else {
        setServerError("Unable to reset password right now.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Set a new password</h1>
            <p className="text-xs text-slate-500">Single-use 10-minute reset verification</p>
          </div>
        </div>

        {checkingToken ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
            Validating reset link...
          </div>
        ) : tokenInvalidMessage ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {tokenInvalidMessage}
            </div>
            <Link
              to="/forgot-password"
              className="block w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Request a New Reset Link
            </Link>
          </div>
        ) : (
          <>
            {remainingSeconds !== null && (
              <div className="mt-5 flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-medium text-indigo-800">
                <span className="flex items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0" />
                  Single-use link expires in
                </span>
                <span className="font-mono text-sm font-bold">
                  {formatCountdown(remainingSeconds)}
                </span>
              </div>
            )}

            {serverError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
              {!initialToken && (
                <div>
                  <label htmlFor="token" className="block text-sm font-medium text-slate-700">
                    Reset token
                  </label>
                  <input
                    id="token"
                    type="text"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="Paste reset token from email"
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Reset links are single-use and expire 10 minutes after being issued.
                  </p>
                </div>
              )}
              {fieldErrors.token && <p className="text-xs text-rose-600">{fieldErrors.token}</p>}

              <PasswordInput
                id="newPassword"
                label="New password"
                value={newPassword}
                onChange={setNewPassword}
                autoComplete="new-password"
                error={fieldErrors.newPassword}
              />
              <p className="text-xs text-slate-500">
                At least 8 characters with uppercase, lowercase, number, and special character.
              </p>

              <PasswordInput
                id="confirmPassword"
                label="Confirm new password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                autoComplete="new-password"
                error={fieldErrors.confirmPassword}
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "Updating password..." : "Reset Password"}
              </button>
            </form>
          </>
        )}

        <p className="mt-6 text-center text-sm text-slate-600">
          Need a fresh link?{" "}
          <Link to="/forgot-password" className="font-semibold text-indigo-600 hover:text-indigo-500">
            Request again
          </Link>
        </p>
      </div>
    </main>
  );
}
