import { apiRequest } from "./client";
import type { MessageResponse, RoleItem } from "../types";

export function fetchRoles(): Promise<RoleItem[]> {
  return apiRequest<RoleItem[]>("/roles");
}

export function createRole(payload: {
  name: string;
  description: string | null;
  permission_ids: string[];
}): Promise<RoleItem> {
  return apiRequest<RoleItem>("/roles", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateRole(
  roleId: string,
  payload: { name?: string; description?: string | null }
): Promise<RoleItem> {
  return apiRequest<RoleItem>(`/roles/${roleId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteRole(roleId: string): Promise<MessageResponse> {
  return apiRequest<MessageResponse>(`/roles/${roleId}`, {
    method: "DELETE",
  });
}

export function assignRolePermissions(
  roleId: string,
  permission_ids: string[]
): Promise<RoleItem> {
  return apiRequest<RoleItem>(`/roles/${roleId}/permissions`, {
    method: "PUT",
    body: JSON.stringify({ permission_ids }),
  });
}
