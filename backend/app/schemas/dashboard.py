from pydantic import BaseModel


class RoleCountItem(BaseModel):
    role: str
    count: int


class DashboardSummaryResponse(BaseModel):
    """Role-scoped summary metrics for the landing dashboard."""

    primary_role: str
    department: str | None
    total_users: int | None = None
    active_users: int | None = None
    inactive_users: int | None = None
    suspended_users: int | None = None
    total_roles: int | None = None
    total_permissions: int | None = None
    team_size: int | None = None
    role_breakdown: list[RoleCountItem] = []
    notes: list[str] = []
