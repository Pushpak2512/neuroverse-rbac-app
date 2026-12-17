import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useAuth } from "../context/AuthContext";

interface ProtectedRouteProps {
  requiredPermissions?: string[];
  allowedRoles?: string[];
  children?: React.ReactNode;
}

export default function ProtectedRoute({
  requiredPermissions,
  allowedRoles,
  children,
}: ProtectedRouteProps) {
  const { user, isLoading, hasPermission, hasAnyRole } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
        <p className="mt-3 text-sm font-medium text-slate-600">Restoring session...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiredPermissions && requiredPermissions.length > 0) {
    const allowed = requiredPermissions.every((perm) => hasPermission(perm));
    if (!allowed) {
      return <Navigate to="/403" replace />;
    }
  }

  if (allowedRoles && allowedRoles.length > 0) {
    if (!hasAnyRole(allowedRoles)) {
      return <Navigate to="/403" replace />;
    }
  }

  return children ? <>{children}</> : <Outlet />;
}
