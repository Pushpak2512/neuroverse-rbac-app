import { useEffect, useState } from "react";
import {
  ArrowRight,
  Building2,
  KeyRound,
  Shield,
  UserCheck,
  UserCircle,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";

import { ApiError } from "../api/client";
import { fetchDashboardSummary } from "../api/dashboard";
import PermissionGate from "../components/PermissionGate";
import StatusBadge from "../components/StatusBadge";
import { useAuth } from "../context/AuthContext";
import type { DashboardSummary } from "../types";

interface DashboardPageProps {
  expectedRole: string;
}

function StatCard({
  label,
  value,
  accent = "text-slate-900",
}: {
  label: string;
  value: number | string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${accent}`}>{value}</p>
    </div>
  );
}

export default function DashboardPage({ expectedRole }: DashboardPageProps) {
  const { user } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await fetchDashboardSummary();
        if (active) {
          setSummary(data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.detail : "Failed to load dashboard summary.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [expectedRole]);

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            {expectedRole} Dashboard
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Welcome back, {user.full_name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Signed in as <span className="font-medium text-slate-800">{user.email}</span>
            {user.department ? ` · ${user.department} Department` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={user.status} />
        </div>
      </div>

      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Loading dashboard summary...
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {summary && !loading && (
        <>
          {(expectedRole === "Super Admin" || expectedRole === "Admin") && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Total Users" value={summary.total_users ?? 0} />
              <StatCard
                label="Active Users"
                value={summary.active_users ?? 0}
                accent="text-emerald-600"
              />
              <StatCard
                label="Suspended / Inactive"
                value={(summary.suspended_users ?? 0) + (summary.inactive_users ?? 0)}
                accent="text-rose-600"
              />
              <StatCard
                label="Roles / Permissions"
                value={`${summary.total_roles ?? 0} / ${summary.total_permissions ?? 0}`}
                accent="text-indigo-600"
              />
            </div>
          )}

          {expectedRole === "Manager" && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Department" value={summary.department ?? "Unassigned"} />
              <StatCard label="Team Members" value={summary.team_size ?? 0} />
              <StatCard
                label="Active Team"
                value={summary.active_users ?? 0}
                accent="text-emerald-600"
              />
              <StatCard
                label="Inactive / Suspended"
                value={(summary.inactive_users ?? 0) + (summary.suspended_users ?? 0)}
                accent="text-rose-600"
              />
            </div>
          )}

          {expectedRole === "Employee" && (
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard label="Department" value={summary.department ?? "Unassigned"} />
              <StatCard label="Active Department Peers" value={summary.team_size ?? 0} />
              <StatCard label="Account Status" value={user.status} accent="text-emerald-600" />
            </div>
          )}

          {(expectedRole === "User" || expectedRole === "Workspace") && (
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard label="Primary Role" value={summary.primary_role} accent="text-indigo-600" />
              <StatCard label="Account Status" value={user.status} accent="text-emerald-600" />
              <StatCard label="Granted Permissions" value={user.permissions.length} />
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Quick permitted actions */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Permitted Actions</h2>
              <p className="mt-1 text-xs text-slate-500">
                Only modules authorized by your current DB permissions are shown.
              </p>
              <div className="mt-4 space-y-2.5">
                <PermissionGate permission="users.read">
                  <Link
                    to="/users"
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 text-sm font-medium text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40"
                  >
                    <span className="flex items-center gap-2.5">
                      <Users className="h-4 w-4 text-indigo-600" />
                      Manage Users
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </Link>
                </PermissionGate>

                <PermissionGate permission="roles.read">
                  <Link
                    to="/roles"
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 text-sm font-medium text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40"
                  >
                    <span className="flex items-center gap-2.5">
                      <Shield className="h-4 w-4 text-indigo-600" />
                      Roles & Dynamic Assignments
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </Link>
                </PermissionGate>

                <PermissionGate permission="permissions.read">
                  <Link
                    to="/permissions"
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 text-sm font-medium text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40"
                  >
                    <span className="flex items-center gap-2.5">
                      <KeyRound className="h-4 w-4 text-indigo-600" />
                      Permission Catalog
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </Link>
                </PermissionGate>

                <Link
                  to="/profile"
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 text-sm font-medium text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40"
                >
                  <span className="flex items-center gap-2.5">
                    <UserCircle className="h-4 w-4 text-indigo-600" />
                    My Profile & Password Settings
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </Link>
              </div>
            </div>

            {/* Role Breakdown or Scope Summary */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              {summary.role_breakdown.length > 0 ? (
                <>
                  <h2 className="text-base font-semibold text-slate-900">Users by Role</h2>
                  <ul className="mt-4 divide-y divide-slate-100">
                    {summary.role_breakdown.map((item) => (
                      <li key={item.role} className="flex items-center justify-between py-2.5 text-sm">
                        <span className="flex items-center gap-2 font-medium text-slate-700">
                          <UserCheck className="h-4 w-4 text-slate-400" />
                          {item.role}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          {item.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                    <Building2 className="h-4 w-4 text-indigo-600" />
                    Workspace Summary
                  </h2>
                  <ul className="mt-4 space-y-2 text-sm text-slate-600">
                    {summary.notes.map((note) => (
                      <li key={note} className="rounded-lg bg-slate-50 px-3.5 py-2.5">
                        {note}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Your Effective Permissions
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {user.permissions.map((perm) => (
                        <span
                          key={perm}
                          className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700"
                        >
                          {perm}
                        </span>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
