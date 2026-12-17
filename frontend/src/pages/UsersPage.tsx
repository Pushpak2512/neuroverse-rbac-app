import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  Search,
  Shield,
  Trash2,
} from "lucide-react";

import { ApiError } from "../api/client";
import { fetchRoles } from "../api/roles";
import {
  assignUserRoles,
  createUser,
  deleteUser,
  fetchAssignableRoles,
  fetchUserById,
  fetchUsers,
  updateUser,
  updateUserStatus,
} from "../api/users";
import Modal from "../components/Modal";
import PasswordInput from "../components/PasswordInput";
import PermissionGate from "../components/PermissionGate";
import StatusBadge from "../components/StatusBadge";
import { useAuth } from "../context/AuthContext";
import type { AccountStatus, RoleSummary, UserItem } from "../types";
import {
  validateEmail,
  validateFullName,
  validateStrongPassword,
} from "../utils/validators";

const PAGE_SIZE = 10;

export default function UsersPage() {
  const { user: currentUser, hasPermission } = useAuth();

  const [users, setUsers] = useState<UserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [departmentInput, setDepartmentInput] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<AccountStatus | "">("");
  const [roleFilter, setRoleFilter] = useState("");

  const [filterRoles, setFilterRoles] = useState<RoleSummary[]>([]);
  const [assignableRoles, setAssignableRoles] = useState<RoleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Modal states
  const [showCreate, setShowCreate] = useState(false);
  const [detailUser, setDetailUser] = useState<UserItem | null>(null);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [rolesTarget, setRolesTarget] = useState<UserItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserItem | null>(null);

  // Create form state
  const [createForm, setCreateForm] = useState({
    full_name: "",
    email: "",
    password: "",
    status: "active" as AccountStatus,
    department: "",
    role_ids: [] as string[],
  });
  const [createError, setCreateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Edit form state
  const [editForm, setEditForm] = useState({
    full_name: "",
    email: "",
    department: "",
  });
  const [editError, setEditError] = useState<string | null>(null);

  // Role assignment state
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [roleModalError, setRoleModalError] = useState<string | null>(null);

  const callerIsSuperAdmin = currentUser?.roles.includes("Super Admin") ?? false;
  const callerIsManagerOnly =
    !(currentUser?.roles.includes("Super Admin") ?? false) &&
    !(currentUser?.roles.includes("Admin") ?? false);

  // Debounce search & department filter inputs
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setSearch(searchInput);
      setDepartmentFilter(departmentInput);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, departmentInput]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchUsers({
        page,
        page_size: PAGE_SIZE,
        search,
        status: statusFilter,
        role: roleFilter,
        department: callerIsManagerOnly ? "" : departmentFilter,
      });
      setUsers(data.items);
      setTotal(data.total);
      setTotalPages(data.total_pages);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.detail : "Failed to load users.",
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, roleFilter, departmentFilter, callerIsManagerOnly]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (hasPermission("roles.read")) {
      fetchRoles()
        .then((roles) =>
          setFilterRoles(roles.map((r) => ({ id: r.id, name: r.name, is_system: r.is_system })))
        )
        .catch(() => {});
    }
    if (hasPermission("users.create") || hasPermission("users.assign_roles")) {
      fetchAssignableRoles()
        .then((roles) => setAssignableRoles(roles))
        .catch(() => {});
    }
  }, [hasPermission]);

  const canManageRow = (row: UserItem): boolean => {
    const targetIsSuperAdmin = row.roles.some((r) => r.name === "Super Admin");
    if (targetIsSuperAdmin && !callerIsSuperAdmin) return false;
    return true;
  };

  const openCreateModal = () => {
    setCreateError(null);
    const defaultRole = assignableRoles.find((r) => r.name === "User") ?? assignableRoles[0];
    setCreateForm({
      full_name: "",
      email: "",
      password: "",
      status: "active",
      department: callerIsManagerOnly ? (currentUser?.department ?? "") : "",
      role_ids: defaultRole ? [defaultRole.id] : [],
    });
    setShowCreate(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const nameErr = validateFullName(createForm.full_name);
    const emailErr = validateEmail(createForm.email);
    const pwErr = validateStrongPassword(createForm.password);
    if (nameErr || emailErr || pwErr) {
      setCreateError(nameErr || emailErr || pwErr);
      return;
    }
    if (createForm.role_ids.length === 0) {
      setCreateError("Select at least one role.");
      return;
    }

    setSubmitting(true);
    try {
      await createUser({
        full_name: createForm.full_name.trim(),
        email: createForm.email.trim().toLowerCase(),
        password: createForm.password,
        status: createForm.status,
        department: createForm.department.trim() || null,
        role_ids: createForm.role_ids,
      });
      setShowCreate(false);
      setBanner({ type: "success", text: "User created successfully." });
      await loadUsers();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.detail : "Failed to create user.");
    } finally {
      setSubmitting(false);
    }
  };

  const openDetailModal = async (userId: string) => {
    try {
      const fresh = await fetchUserById(userId);
      setDetailUser(fresh);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.detail : "Unable to load user details.",
      });
    }
  };

  const openEditModal = (row: UserItem) => {
    setEditError(null);
    setEditingUser(row);
    setEditForm({
      full_name: row.full_name,
      email: row.email,
      department: row.department ?? "",
    });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);

    const nameErr = validateFullName(editForm.full_name);
    const emailErr = validateEmail(editForm.email);
    if (nameErr || emailErr) {
      setEditError(nameErr || emailErr);
      return;
    }

    setSubmitting(true);
    try {
      await updateUser(editingUser.id, {
        full_name: editForm.full_name.trim(),
        email: editForm.email.trim().toLowerCase(),
        ...(callerIsManagerOnly ? {} : { department: editForm.department.trim() || null }),
      });
      setEditingUser(null);
      setBanner({ type: "success", text: "User updated successfully." });
      await loadUsers();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.detail : "Failed to update user.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (row: UserItem, nextStatus: AccountStatus) => {
    try {
      await updateUserStatus(row.id, nextStatus);
      setBanner({
        type: "success",
        text: `Updated ${row.full_name}'s status to ${nextStatus}.`,
      });
      await loadUsers();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.detail : "Failed to update user status.",
      });
    }
  };

  const openRolesModal = (row: UserItem) => {
    setRoleModalError(null);
    setRolesTarget(row);
    setSelectedRoleIds(row.roles.map((r) => r.id));
  };

  const handleAssignRolesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rolesTarget) return;
    if (selectedRoleIds.length === 0) {
      setRoleModalError("At least one role must remain selected.");
      return;
    }
    setSubmitting(true);
    try {
      await assignUserRoles(rolesTarget.id, selectedRoleIds);
      setRolesTarget(null);
      setBanner({ type: "success", text: "User roles updated." });
      await loadUsers();
    } catch (err) {
      setRoleModalError(err instanceof ApiError ? err.detail : "Failed to assign roles.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await deleteUser(deleteTarget.id);
      setDeleteTarget(null);
      setBanner({ type: "success", text: "User deleted (soft delete) and sessions revoked." });
      await loadUsers();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.detail : "Failed to delete user.",
      });
      setDeleteTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleIdInList = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">User Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            {callerIsManagerOnly
              ? currentUser?.department
                ? `Showing non-admin users in ${currentUser.department} department.`
                : "No department assigned to your Manager account."
              : "Search, filter, create, update, and manage account statuses."}
          </p>
        </div>

        <PermissionGate permission="users.create">
          <button
            type="button"
            onClick={openCreateModal}
            disabled={callerIsManagerOnly && !currentUser?.department}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Create User
          </button>
        </PermissionGate>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Search & Filters */}
      <div
        className={`grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${
          callerIsManagerOnly ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4"
        }`}
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name or email..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
          />
        </div>

        {!callerIsManagerOnly && (
          <input
            type="text"
            aria-label="Filter by department"
            value={departmentInput}
            onChange={(e) => setDepartmentInput(e.target.value)}
            placeholder="Filter by department..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
          />
        )}

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value as AccountStatus | "");
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="suspended">Suspended</option>
        </select>

        <select
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) => {
            setPage(1);
            setRoleFilter(e.target.value);
          }}
          disabled={filterRoles.length === 0 && assignableRoles.length === 0}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-50"
        >
          <option value="">All Roles</option>
          {(filterRoles.length > 0 ? filterRoles : assignableRoles).map((r) => (
            <option key={r.id} value={r.name}>
              {r.name}
            </option>
          ))}
        </select>
      </div>

      {/* Users Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Roles</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No matching users found.
                  </td>
                </tr>
              ) : (
                users.map((row) => {
                  const manageable = canManageRow(row);
                  const isSelf = row.id === currentUser?.id;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{row.full_name}</p>
                        <p className="text-xs text-slate-500">{row.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {row.roles.map((r) => (
                            <span
                              key={r.id}
                              className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700"
                            >
                              {r.name}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{row.department ?? "—"}</td>
                      <td className="px-4 py-3">
                        {hasPermission("users.manage_status") && manageable && !isSelf ? (
                          <select
                            aria-label={`Change status for ${row.full_name}`}
                            value={row.status}
                            onChange={(e) =>
                              handleStatusChange(row, e.target.value as AccountStatus)
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
                          >
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                            <option value="suspended">Suspended</option>
                          </select>
                        ) : (
                          <StatusBadge status={row.status} />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openDetailModal(row.id)}
                            title="View details"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {hasPermission("users.update") && manageable && (
                            <button
                              type="button"
                              onClick={() => openEditModal(row)}
                              title="Edit user"
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}

                          {hasPermission("users.assign_roles") && manageable && !isSelf && (
                            <button
                              type="button"
                              onClick={() => openRolesModal(row)}
                              title="Assign roles"
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                            >
                              <Shield className="h-4 w-4" />
                            </button>
                          )}

                          {hasPermission("users.delete") && manageable && !isSelf && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(row)}
                              title="Delete user"
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
          <span>
            Total: <strong className="text-slate-900">{total}</strong> user{total === 1 ? "" : "s"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span>
              Page {totalPages === 0 ? 0 : page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Create User Modal */}
      {showCreate && (
        <Modal title="Create User" onClose={() => setShowCreate(false)}>
          {createError && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {createError}
            </div>
          )}
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Full Name</label>
              <input
                type="text"
                value={createForm.full_name}
                onChange={(e) => setCreateForm({ ...createForm, full_name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <PasswordInput
              id="create-user-pw"
              label="Initial Password"
              value={createForm.password}
              onChange={(val) => setCreateForm({ ...createForm, password: val })}
              autoComplete="new-password"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700">Status</label>
                <select
                  value={createForm.status}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, status: e.target.value as AccountStatus })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Department</label>
                <input
                  type="text"
                  value={createForm.department}
                  disabled={callerIsManagerOnly}
                  onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })}
                  placeholder="Engineering"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-100"
                />
              </div>
            </div>
            <div>
              <span className="block text-sm font-medium text-slate-700">Assign Roles</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {assignableRoles.map((role) => (
                  <label
                    key={role.id}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={createForm.role_ids.includes(role.id)}
                      onChange={() =>
                        setCreateForm({
                          ...createForm,
                          role_ids: toggleIdInList(createForm.role_ids, role.id),
                        })
                      }
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    {role.name}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {submitting ? "Creating..." : "Create User"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* User Detail Modal */}
      {detailUser && (
        <Modal title="User Details" onClose={() => setDetailUser(null)}>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Full Name</dt>
              <dd className="font-semibold text-slate-900">{detailUser.full_name}</dd>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Email</dt>
              <dd className="text-slate-900">{detailUser.email}</dd>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Status</dt>
              <dd>
                <StatusBadge status={detailUser.status} />
              </dd>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Department</dt>
              <dd className="text-slate-900">{detailUser.department ?? "—"}</dd>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Roles</dt>
              <dd className="flex flex-wrap justify-end gap-1">
                {detailUser.roles.map((r) => (
                  <span
                    key={r.id}
                    className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700"
                  >
                    {r.name}
                  </span>
                ))}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Created</dt>
              <dd className="text-slate-700">
                {new Date(detailUser.created_at).toLocaleString()}
              </dd>
            </div>
          </dl>
        </Modal>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <Modal title={`Edit ${editingUser.full_name}`} onClose={() => setEditingUser(null)}>
          {editError && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {editError}
            </div>
          )}
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Full Name</label>
              <input
                type="text"
                value={editForm.full_name}
                onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Department</label>
              <input
                type="text"
                value={editForm.department}
                disabled={callerIsManagerOnly}
                onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {submitting ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Assign Roles Modal */}
      {rolesTarget && (
        <Modal
          title={`Assign Roles — ${rolesTarget.full_name}`}
          onClose={() => setRolesTarget(null)}
        >
          {roleModalError && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {roleModalError}
            </div>
          )}
          <form onSubmit={handleAssignRolesSubmit} className="space-y-4">
            <div className="space-y-2">
              {assignableRoles.map((role) => (
                <label
                  key={role.id}
                  className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm hover:bg-slate-50"
                >
                  <span className="font-medium text-slate-800">{role.name}</span>
                  <input
                    type="checkbox"
                    checked={selectedRoleIds.includes(role.id)}
                    onChange={() =>
                      setSelectedRoleIds((prev) => toggleIdInList(prev, role.id))
                    }
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRolesTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {submitting ? "Updating..." : "Save Roles"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <Modal title="Confirm User Deletion" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-slate-600">
            Are you sure you want to soft-delete{" "}
            <strong className="text-slate-900">{deleteTarget.full_name}</strong> (
            {deleteTarget.email})? Their active sessions will be revoked immediately.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleDeleteConfirm}
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
            >
              {submitting ? "Deleting..." : "Delete User"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
