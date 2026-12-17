import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { ApiError } from "../api/client";
import {
  createPermission,
  deletePermission,
  fetchPermissions,
  updatePermission,
} from "../api/permissions";
import { assignRolePermissions, fetchRoles } from "../api/roles";
import Modal from "../components/Modal";
import PermissionGate from "../components/PermissionGate";
import { useAuth } from "../context/AuthContext";
import type { PermissionItem, RoleItem } from "../types";

export default function PermissionsPage() {
  const { user: currentUser, hasPermission, refreshUser } = useAuth();
  const [searchParams] = useSearchParams();

  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [selectedPermIds, setSelectedPermIds] = useState<string[]>([]);

  const [permSearch, setPermSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Create/Edit/Delete Permission modals
  const [showCreate, setShowCreate] = useState(false);
  const [createCode, setCreateCode] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [editingPerm, setEditingPerm] = useState<PermissionItem | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<PermissionItem | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const callerIsSuperAdmin = currentUser?.roles.includes("Super Admin") ?? false;
  const callerPermCodes = useMemo(
    () => new Set(currentUser?.permissions ?? []),
    [currentUser]
  );

  const canReadRoles = hasPermission("roles.read");
  const canAssignPerms = hasPermission("roles.assign_permissions");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const permsData = await fetchPermissions();
      setPermissions(permsData);

      if (canReadRoles) {
        const rolesData = await fetchRoles();
        setRoles(rolesData);
        const paramRoleId = searchParams.get("roleId");
        const initialRole =
          rolesData.find((r) => r.id === paramRoleId) ??
          rolesData.find((r) => r.id === selectedRoleId) ??
          rolesData.find((r) => r.name !== "Super Admin") ??
          rolesData[0];

        if (initialRole) {
          setSelectedRoleId(initialRole.id);
          setSelectedPermIds(initialRole.permissions.map((p) => p.id));
        }
      }
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.detail : "Failed to load permissions.",
      });
    } finally {
      setLoading(false);
    }
  }, [canReadRoles, searchParams, selectedRoleId]);

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canReadRoles]);

  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? null;
  const roleLocked =
    !canAssignPerms ||
    (selectedRole?.name === "Super Admin" && !callerIsSuperAdmin);

  const handleSelectRole = (roleId: string) => {
    setSelectedRoleId(roleId);
    const role = roles.find((r) => r.id === roleId);
    setSelectedPermIds(role ? role.permissions.map((p) => p.id) : []);
  };

  const handleSaveRolePermissions = async () => {
    if (!selectedRole) return;
    setSavingMatrix(true);
    setBanner(null);
    try {
      const updated = await assignRolePermissions(selectedRole.id, selectedPermIds);
      setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setBanner({
        type: "success",
        text: `Updated permissions for "${updated.name}". Changes are active immediately.`,
      });
      await refreshUser();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.detail : "Failed to update role permissions.",
      });
    } finally {
      setSavingMatrix(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (createCode.trim().length < 3) {
      setModalError("Permission code must be at least 3 characters (e.g., reports.export).");
      return;
    }
    setSubmitting(true);
    try {
      await createPermission({
        code: createCode.trim().toLowerCase(),
        description: createDesc.trim() || null,
      });
      setShowCreate(false);
      setBanner({ type: "success", text: "Custom permission created." });
      await loadData();
      await refreshUser();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.detail : "Failed to create permission.");
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (perm: PermissionItem) => {
    setModalError(null);
    setEditingPerm(perm);
    setEditCode(perm.code);
    setEditDesc(perm.description ?? "");
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPerm) return;
    setModalError(null);
    setSubmitting(true);
    try {
      await updatePermission(editingPerm.id, {
        ...(editingPerm.is_system ? {} : { code: editCode.trim().toLowerCase() }),
        description: editDesc.trim() || null,
      });
      setEditingPerm(null);
      setBanner({ type: "success", text: "Permission updated." });
      await loadData();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.detail : "Failed to update permission.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await deletePermission(deleteTarget.id);
      setDeleteTarget(null);
      setBanner({ type: "success", text: "Custom permission deleted." });
      await loadData();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.detail : "Failed to delete permission.",
      });
      setDeleteTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredPermissions = permissions.filter((perm) => {
    const q = permSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      perm.code.toLowerCase().includes(q) ||
      (perm.description ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Permission Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Assign permissions dynamically to roles and manage the permission catalog.
          </p>
        </div>

        <PermissionGate permission="permissions.create">
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setCreateCode("");
              setCreateDesc("");
              setShowCreate(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Create Permission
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

      {/* Role-Permission Assignment Matrix */}
      {canReadRoles && roles.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Assign Permissions to Role
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {canAssignPerms
                  ? "Select a role and toggle permissions. Changes take effect immediately without redeployment."
                  : "Read-only view (requires roles.assign_permissions to modify)."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Select role"
                value={selectedRoleId}
                onChange={(e) => handleSelectRole(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-indigo-500"
              >
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>

              {canAssignPerms && (
                <button
                  type="button"
                  disabled={roleLocked || savingMatrix}
                  onClick={handleSaveRolePermissions}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  {savingMatrix ? "Saving..." : "Save Permissions"}
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {permissions.map((perm) => {
              const checked = selectedPermIds.includes(perm.id);
              const callerCanGrant = callerIsSuperAdmin || callerPermCodes.has(perm.code);
              const disabled = roleLocked || !callerCanGrant;

              return (
                <label
                  key={perm.id}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm transition ${
                    checked
                      ? "border-indigo-200 bg-indigo-50/50"
                      : "border-slate-200 bg-white"
                  } ${disabled ? "cursor-not-allowed opacity-65" : "cursor-pointer hover:border-indigo-300"}`}
                >
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={checked}
                    onChange={() =>
                      setSelectedPermIds((prev) =>
                        prev.includes(perm.id)
                          ? prev.filter((id) => id !== perm.id)
                          : [...prev, perm.id]
                      )
                    }
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-semibold text-slate-900">
                      {perm.code}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {perm.description || "Custom permission"}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        </section>
      )}

      {/* Permission Catalog Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Permission Catalog</h2>
            <p className="text-xs text-slate-500">
              Core system permission codes cannot be renamed or deleted.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={permSearch}
              onChange={(e) => setPermSearch(e.target.value)}
              placeholder="Filter permissions..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    Loading permissions...
                  </td>
                </tr>
              ) : filteredPermissions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No matching permissions.
                  </td>
                </tr>
              ) : (
                filteredPermissions.map((perm) => (
                  <tr key={perm.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      {perm.code}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{perm.description ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          perm.is_system
                            ? "bg-slate-100 text-slate-700"
                            : "bg-indigo-50 text-indigo-700"
                        }`}
                      >
                        {perm.is_system ? "System" : "Custom"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        {hasPermission("permissions.update") && (
                          <button
                            type="button"
                            onClick={() => openEditModal(perm)}
                            title="Edit permission"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {hasPermission("permissions.delete") && !perm.is_system && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(perm)}
                            title="Delete custom permission"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create Permission Modal */}
      {showCreate && (
        <Modal title="Create Custom Permission" onClose={() => setShowCreate(false)}>
          {modalError && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {modalError}
            </div>
          )}
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Permission Code</label>
              <input
                type="text"
                value={createCode}
                onChange={(e) => setCreateCode(e.target.value)}
                placeholder="reports.export"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Description</label>
              <input
                type="text"
                value={createDesc}
                onChange={(e) => setCreateDesc(e.target.value)}
                placeholder="Allow exporting audit CSV reports"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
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
                {submitting ? "Creating..." : "Create"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Permission Modal */}
      {editingPerm && (
        <Modal title="Edit Permission" onClose={() => setEditingPerm(null)}>
          {modalError && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {modalError}
            </div>
          )}
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Permission Code</label>
              <input
                type="text"
                value={editCode}
                disabled={editingPerm.is_system}
                onChange={(e) => setEditCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500 disabled:bg-slate-100"
              />
              {editingPerm.is_system && (
                <p className="mt-1 text-xs text-slate-500">
                  Core system permission codes cannot be renamed.
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Description</label>
              <input
                type="text"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPerm(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {submitting ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Permission Modal */}
      {deleteTarget && (
        <Modal title="Delete Custom Permission" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-slate-600">
            Delete custom permission{" "}
            <strong className="font-mono text-slate-900">{deleteTarget.code}</strong>? It will be
            removed from any roles holding it.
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
              {submitting ? "Deleting..." : "Delete"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
