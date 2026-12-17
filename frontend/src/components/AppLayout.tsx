import { useState } from "react";
import {
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  ShieldCheck,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import StatusBadge from "./StatusBadge";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

export default function AppLayout() {
  const { user, logout, hasPermission, getDefaultDashboardPath } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!user) return null;

  const navItems: NavItem[] = [
    {
      label: "Dashboard",
      to: getDefaultDashboardPath(user),
      icon: LayoutDashboard,
      visible: true,
    },
    {
      label: "User Management",
      to: "/users",
      icon: Users,
      visible: hasPermission("users.read"),
    },
    {
      label: "Role Management",
      to: "/roles",
      icon: Shield,
      visible: hasPermission("roles.read"),
    },
    {
      label: "Permissions",
      to: "/permissions",
      icon: KeyRound,
      visible: hasPermission("permissions.read"),
    },
    {
      label: "My Profile",
      to: "/profile",
      icon: UserCircle,
      visible: true,
    },
  ];

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="mt-6 space-y-1 px-3">
      {navItems
        .filter((item) => item.visible)
        .map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <ShieldCheck className="h-6 w-6 text-indigo-600" />
          <span className="text-base font-bold tracking-tight text-slate-900">
            NeuroVerse RBAC
          </span>
        </div>

        <div className="flex-1 overflow-y-auto">{renderNavLinks()}</div>

        <div className="border-t border-slate-200 p-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="truncate text-sm font-semibold text-slate-900">{user.full_name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {user.roles.map((role) => (
                <span
                  key={role}
                  className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700"
                >
                  {role}
                </span>
              ))}
              <StatusBadge status={user.status} />
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" />
            Log Out
          </button>
        </div>
      </aside>

      {/* Mobile header */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <Menu className="h-5 w-5" />
          </button>
          <ShieldCheck className="h-5 w-5 text-indigo-600" />
          <span className="text-sm font-bold text-slate-900">NeuroVerse RBAC</span>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700"
        >
          <LogOut className="h-3.5 w-3.5" />
          Logout
        </button>
      </header>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-indigo-600" />
                <span className="font-bold text-slate-900">NeuroVerse RBAC</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderNavLinks(() => setMobileOpen(false))}
            </div>
            <div className="border-t border-slate-200 p-4 text-xs text-slate-600">
              <p className="font-semibold text-slate-900">{user.full_name}</p>
              <p className="truncate">{user.email}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {user.roles.map((r) => (
                  <span key={r} className="rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                    {r}
                  </span>
                ))}
                <StatusBadge status={user.status} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main page content */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-6xl">{<Outlet />}</div>
      </main>
    </div>
  );
}
