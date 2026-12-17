import { useCallback, useEffect, useState } from "react";
import { KeyRound, Pencil, Plus, Shield, Trash2, Users } from "lucide-react";
import { Link } from "react-router-dom";

import { ApiError } from "../api/client";
import { fetchPermissions } from "../api/permissions";
import { createRole, deleteRole, fetchRoles, updateRole } from "../api/roles";
import Modal from "../components/Modal";
import PermissionGate from "../components/PermissionGate";
import { useAuth } from "../context/AuthContext";
import type { PermissionItem, RoleItem } from "../types";

export default function RolesPage() {
  const { user: currentUser, hasPermission, refreshUser } = useAuth();
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [allPermissions, setAllPermissions] = useState<PermissionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createPermIds, setCreatePermIds] = useState<string[]>([]);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Edit modal
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<RoleItem | null>(null);

  const callerIsSuperAdmin = currentUser?.roles.includes("Super Admin") ?? false;
  const callerPermCodes = new Set(currentUser?.permissions ?? []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const rolesData = await fetchRoles();
      setRoles(rolesData);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.detail : "Failed to load roles.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    if (hasPermission("permissions.read")) {
      fetchPermissions()
        .then(setAllPermissions)
        .catch(() => {});
    }
  }, [loadData, hasPermission]);

  const openCreateModal = () => {
    setModalError(null);
    setCreateName("");
    setCreateDesc("");
    setCreatePermIds([]);
    setShowCreate(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (createName.trim().length < 2) {
      setModalError("Role name must be at least 2 characters.");
      return;
    }
    setSubmitting(true);
    try {
      await createRole({
        name: createName.trim(),
        description: createDesc.trim() || null,
        permission_ids: createPermIds,
      });
      setShowCreate(false);
      setBanner({ type: "success", text: "Custom role created." });
      await loadData();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.detail : "Failed to create role.");
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (role: RoleItem) => {
    setModalError(null);
    setEditingRole(role);
    setEditName(role.name);
    setEditDesc(role.description ?? "");
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole) return;
    setModalError(null);
    if (!editingRole.is_system && editName.trim().length < 2) {
      setModalError("Role name must be at least 2 characters.");
      return;
    }
    setSubmitting(true);
    try {
      await updateRole(editingRole.id, {
        ...(editingRole.is_system ? {} : { name: editName.trim() }),
        description: editDesc.trim() || null,
      });
      setEditingRole(null);
      setBanner({ type: "success", text: "Role updated." });
      await loadData();
      await refreshUser();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.detail : "Failed to update role.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await deleteRole(deleteTarget.id);
      setDeleteTarget(null);
      setBanner({ type: "success", text: "Custom role deleted." });
      await loadData();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.detail : "Failed to delete role.",
      });
      setDeleteTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Role Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            View roles, create custom roles, and inspect assigned permissions.
          </p>
        </div>

        <PermissionGate permission="roles.create">
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Create Role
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

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading roles...
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {roles.map((role) => {
            const lockedSuperAdmin = role.name === "Super Admin" && !callerIsSuperAdmin;
            return (
              <div
                key={role.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                        <Shield className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-bold text-slate-900">{role.name}</h2>
                          {role.is_system && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                              System
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                          <Users className="h-3.5 w-3.5" />
                          {role.user_count} active user{role.user_count === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      {hasPermission("roles.update") && !lockedSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => openEditModal(role)}
                          title="Edit role"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {hasPermission("roles.delete") && !role.is_system && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(role)}
                          disabled={role.user_count > 0}
                          title={
                            role.user_count > 0
                              ? "Unassign active users before deleting"
                              : "Delete custom role"
                          }
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="mt-3 text-sm text-slate-600">
                    {role.description || "No description provided."}
                  </p>

                  <div className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Permissions ({role.permissions.length})
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {role.permissions.length === 0 ? (
                        <span className="text-xs text-slate-400">No permissions assigned</span>
                      ) : (
                        role.permissions.map((perm) => (
                          <span
                            key={perm.id}
                            className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                          >
                            {perm.code}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {hasPermission("permissions.read") &&
                  hasPermission("roles.assign_permissions") &&
                  !lockedSuperAdmin && (
                    <div className="mt-5 border-t border-slate-100 pt-3">
                      <Link
                        to={`/permissions?roleId=${role.id}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-500"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Edit Role Permissions
                      </Link>
                    </div>
                  )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Role Modal */}
      {showCreate && (
        <Modal title="Create Custom Role" onClose={() => setShowCreate(false)}>
          {modalError && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {modalError}
            </div>
          )}
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Role Name</label>
              <input
                type="text"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="Auditor"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Description</label>
              <input
                type="text"
                value={createDesc}
                onChange={(e) => setCreateDesc(e.target.value)}
                placeholder="Read-only compliance auditor"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            {allPermissions.length > 0 && (
              <div>
                <span className="block text-sm font-medium text-slate-700">
                  Initial Permissions
                </span>
                <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-3">
                  {allPermissions.map((perm) => {
                    const allowed = callerIsSuperAdmin || callerPermCodes.has(perm.code);
                    return (
                      <label
                        key={perm.id}
                        className={`flex items-center justify-between text-xs ${
                          allowed ? "cursor-pointer text-slate-700" : "cursor-not-allowed text-slate-400"
                        }`}
                      >
                        <span className="font-mono">{perm.code}</span>
                        <input
                          type="checkbox"
                          disabled={!allowed}
                          checked={createPermIds.includes(perm.id)}
                          onChange={() =>
                            setCreatePermIds((prev) =>
                              prev.includes(perm.id)
                                ? prev.filter((id) => id !== perm.id)
                                : [...prev, perm.id]
                            )
                          }
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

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
                {submitting ? "Creating..." : "Create Role"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Role Modal */}
      {editingRole && (
        <Modal title={`Edit Role — ${editingRole.name}`} onClose={() => setEditingRole(null)}>
          {modalError && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {modalError}
            </div>
          )}
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Role Name</label>
              <input
                type="text"
                value={editName}
                disabled={editingRole.is_system}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-100"
              />
              {editingRole.is_system && (
                <p className="mt-1 text-xs text-slate-500">
                  Core system role names cannot be changed.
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
                onClick={() => setEditingRole(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {submitting ? "Saving..." : "Save Role"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Role Modal */}
      {deleteTarget && (
        <Modal title="Delete Custom Role" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-slate-600">
            Delete custom role <strong className="text-slate-900">{deleteTarget.name}</strong>?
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
