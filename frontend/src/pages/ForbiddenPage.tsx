import { ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";

import { useAuth } from "../context/AuthContext";

export default function ForbiddenPage() {
  const { user, getDefaultDashboardPath } = useAuth();

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <p className="mt-4 text-xs font-bold uppercase tracking-widest text-rose-600">
          Error 403
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Access Denied</h1>
        <p className="mt-2 text-sm text-slate-600">
          You do not have the required role or permission to view this page. All access checks are
          enforced by the backend.
        </p>

        {user && (
          <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
            Signed in as <span className="font-semibold text-slate-900">{user.full_name}</span> (
            {user.roles.join(", ")})
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          {user ? (
            <Link
              to={getDefaultDashboardPath(user)}
              className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Go to My Dashboard
            </Link>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Go to Login
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
