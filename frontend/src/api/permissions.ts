import { apiRequest } from "./client";
import type { MessageResponse, PermissionItem } from "../types";

export function fetchPermissions(): Promise<PermissionItem[]> {
  return apiRequest<PermissionItem[]>("/permissions");
}

export function createPermission(payload: {
  code: string;
  description: string | null;
}): Promise<PermissionItem> {
  return apiRequest<PermissionItem>("/permissions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updatePermission(
  permissionId: string,
  payload: { code?: string; description?: string | null }
): Promise<PermissionItem> {
  return apiRequest<PermissionItem>(`/permissions/${permissionId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deletePermission(permissionId: string): Promise<MessageResponse> {
  return apiRequest<MessageResponse>(`/permissions/${permissionId}`, {
    method: "DELETE",
  });
}
