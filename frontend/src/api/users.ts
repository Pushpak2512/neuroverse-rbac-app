import { apiRequest } from "./client";
import type {
  AccountStatus,
  MessageResponse,
  PaginatedResponse,
  RoleSummary,
  UserItem,
} from "../types";

export interface UsersQueryParams {
  page?: number;
  page_size?: number;
  search?: string;
  status?: AccountStatus | "";
  role?: string;
  department?: string;
}

export function fetchUsers(params: UsersQueryParams = {}): Promise<PaginatedResponse<UserItem>> {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.page_size) query.set("page_size", String(params.page_size));
  if (params.search?.trim()) query.set("search", params.search.trim());
  if (params.status) query.set("status", params.status);
  if (params.role?.trim()) query.set("role", params.role.trim());
  if (params.department?.trim()) query.set("department", params.department.trim());

  const qs = query.toString();
  return apiRequest<PaginatedResponse<UserItem>>(`/users${qs ? `?${qs}` : ""}`);
}

export function fetchAssignableRoles(): Promise<RoleSummary[]> {
  return apiRequest<RoleSummary[]>("/users/meta/assignable-roles");
}

export function fetchUserById(userId: string): Promise<UserItem> {
  return apiRequest<UserItem>(`/users/${userId}`);
}

export function createUser(payload: {
  full_name: string;
  email: string;
  password: string;
  status: AccountStatus;
  department: string | null;
  role_ids: string[];
}): Promise<UserItem> {
  return apiRequest<UserItem>("/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateUser(
  userId: string,
  payload: { full_name?: string; email?: string; department?: string | null }
): Promise<UserItem> {
  return apiRequest<UserItem>(`/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function updateUserStatus(userId: string, status: AccountStatus): Promise<UserItem> {
  return apiRequest<UserItem>(`/users/${userId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function assignUserRoles(userId: string, role_ids: string[]): Promise<UserItem> {
  return apiRequest<UserItem>(`/users/${userId}/roles`, {
    method: "PUT",
    body: JSON.stringify({ role_ids }),
  });
}

export function deleteUser(userId: string): Promise<MessageResponse> {
  return apiRequest<MessageResponse>(`/users/${userId}`, {
    method: "DELETE",
  });
}
