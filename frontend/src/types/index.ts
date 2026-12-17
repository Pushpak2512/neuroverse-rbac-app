export type AccountStatus = "active" | "inactive" | "suspended";

export interface UserMe {
  id: string;
  full_name: string;
  email: string;
  status: AccountStatus;
  department: string | null;
  roles: string[];
  permissions: string[];
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserMe;
}

export interface RegisterResponse {
  message: string;
  user: UserMe;
}

export interface MessageResponse {
  message: string;
}

export interface RoleCountItem {
  role: string;
  count: number;
}

export interface DashboardSummary {
  primary_role: string;
  department: string | null;
  total_users: number | null;
  active_users: number | null;
  inactive_users: number | null;
  suspended_users: number | null;
  total_roles: number | null;
  total_permissions: number | null;
  team_size: number | null;
  role_breakdown: RoleCountItem[];
  notes: string[];
}

export interface PermissionItem {
  id: string;
  code: string;
  description: string | null;
  is_system: boolean;
  created_at: string;
}

export interface RoleSummary {
  id: string;
  name: string;
  is_system: boolean;
}

export interface RoleItem {
  id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  permissions: PermissionItem[];
  user_count: number;
  created_at: string;
  updated_at: string;
}

export interface UserItem {
  id: string;
  full_name: string;
  email: string;
  status: AccountStatus;
  department: string | null;
  roles: RoleSummary[];
  created_at: string;
  updated_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
