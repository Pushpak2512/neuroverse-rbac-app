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
