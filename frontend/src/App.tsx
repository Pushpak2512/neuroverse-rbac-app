import { useEffect, useState } from "react";

interface HealthResponse {
  status: string;
  service: string;
  environment: string;
}

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const apiBase = import.meta.env.VITE_API_BASE_URL || "/api";
    fetch(`${apiBase}/health`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return (await res.json()) as HealthResponse;
      })
      .then((data) => {
        setHealth(data);
        setError(null);
      })
      .catch((err: Error) => {
        setError(err.message || "Unable to reach backend");
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          Milestone M0 · Skeleton
        </span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          NeuroVerse RBAC Portal
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Authentication and Role-Based Access Control full-stack application.
        </p>

        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">
              Backend Health (`/api/health`)
            </span>
            {loading ? (
              <span className="text-xs font-medium text-slate-500">Checking...</span>
            ) : health ? (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                Connected ({health.status})
              </span>
            ) : (
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                Disconnected
              </span>
            )}
          </div>

          {health && (
            <dl className="mt-3 space-y-1 text-xs text-slate-600">
              <div className="flex justify-between">
                <dt>Service:</dt>
                <dd className="font-mono">{health.service}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Environment:</dt>
                <dd className="font-mono">{health.environment}</dd>
              </div>
            </dl>
          )}

          {error && (
            <p className="mt-2 text-xs text-rose-600">
              Error: {error}. Start the FastAPI server or check Vercel `/api` rewrite.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
