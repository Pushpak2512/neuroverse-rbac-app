import { useEffect, useState } from "react";
import { Clock, Mail } from "lucide-react";
import { Link } from "react-router-dom";

import { requestPasswordReset } from "../api/auth";
import { ApiError } from "../api/client";
import { formatCountdown, validateEmail } from "../utils/validators";

const RESET_TTL_SECONDS = 10 * 60;

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (remainingSeconds === null || remainingSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [remainingSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setSuccessMessage(null);

    const err = validateEmail(email);
    if (err) {
      setFieldError(err);
      return;
    }
    setFieldError(null);
    setSubmitting(true);

    try {
      const res = await requestPasswordReset(email.trim().toLowerCase());
      setSuccessMessage(res.message);
      setRemainingSeconds(RESET_TTL_SECONDS);
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.detail);
      } else {
        setServerError("Unable to send request right now. Please try again.");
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
            <Mail className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Forgot password</h1>
            <p className="text-xs text-slate-500">We will send a 10-minute single-use link</p>
          </div>
        </div>

        {successMessage && (
          <div className="mt-5 space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">
            <p>{successMessage}</p>
            {remainingSeconds !== null && (
              <div className="flex items-center gap-2 border-t border-emerald-200/70 pt-2 text-xs font-medium">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {remainingSeconds > 0 ? (
                  <span>
                    Link validity timer:{" "}
                    <strong className="font-mono">{formatCountdown(remainingSeconds)}</strong>{" "}
                    (single-use, expires after 10 minutes).
                  </span>
                ) : (
                  <span className="text-amber-800">
                    10 minutes have elapsed — the previous link has expired. Submit again to send
                    a new link.
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {serverError && (
          <div className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">
              Account email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@neuroverse.dev"
              className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition focus:ring-2 ${
                fieldError
                  ? "border-rose-300 focus:border-rose-500 focus:ring-rose-200"
                  : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-200"
              }`}
            />
            {fieldError && <p className="mt-1 text-xs text-rose-600">{fieldError}</p>}
          </div>

          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Disclaimer: Password reset links are single-use and automatically expire{" "}
            <strong>10 minutes</strong> after being issued.
          </p>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Sending..." : "Send Reset Link"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Remembered your password?{" "}
          <Link to="/login" className="font-semibold text-indigo-600 hover:text-indigo-500">
            Back to Sign In
          </Link>
        </p>
      </div>
    </main>
  );
}
