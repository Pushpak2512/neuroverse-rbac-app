import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import AppLayout from "./components/AppLayout";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider, useAuth } from "./context/AuthContext";
import DashboardPage from "./pages/DashboardPage";
import ForbiddenPage from "./pages/ForbiddenPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";

function DashboardRedirect() {
  const { user, isLoading, getDefaultDashboardPath } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Restoring session...
      </div>
    );
  }
  return <Navigate to={getDefaultDashboardPath(user)} replace />;
}

function M6PlaceholderPage({ title }: { title: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <span className="inline-flex rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
        Authorized Route
      </span>
      <h1 className="mt-3 text-xl font-bold text-slate-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-600">
        Route guard verified. Full interactive UI for this module will be enabled in Milestone M6.
      </p>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/403" element={<ForbiddenPage />} />

          {/* Authenticated routes */}
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<DashboardRedirect />} />

              <Route
                path="/dashboard/super-admin"
                element={
                  <ProtectedRoute allowedRoles={["Super Admin"]}>
                    <DashboardPage expectedRole="Super Admin" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/admin"
                element={
                  <ProtectedRoute allowedRoles={["Admin"]}>
                    <DashboardPage expectedRole="Admin" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/manager"
                element={
                  <ProtectedRoute allowedRoles={["Manager"]}>
                    <DashboardPage expectedRole="Manager" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/employee"
                element={
                  <ProtectedRoute allowedRoles={["Employee"]}>
                    <DashboardPage expectedRole="Employee" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/user"
                element={
                  <ProtectedRoute allowedRoles={["User"]}>
                    <DashboardPage expectedRole="User" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/workspace"
                element={<DashboardPage expectedRole="Workspace" />}
              />

              <Route
                path="/users"
                element={
                  <ProtectedRoute requiredPermissions={["users.read"]}>
                    <M6PlaceholderPage title="User Management" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/roles"
                element={
                  <ProtectedRoute requiredPermissions={["roles.read"]}>
                    <M6PlaceholderPage title="Role Management" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/permissions"
                element={
                  <ProtectedRoute requiredPermissions={["permissions.read"]}>
                    <M6PlaceholderPage title="Permission Management" />
                  </ProtectedRoute>
                }
              />
              <Route path="/profile" element={<M6PlaceholderPage title="My Profile" />} />
            </Route>
          </Route>

          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
