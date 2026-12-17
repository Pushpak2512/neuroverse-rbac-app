from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.rbac import ELEVATED_ROLES, user_role_names
from app.db.session import get_db
from app.models.permission import Permission
from app.models.role import Role
from app.models.user import User, UserRole
from app.schemas.dashboard import DashboardSummaryResponse, RoleCountItem

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])

ROLE_PRECEDENCE = ["Super Admin", "Admin", "Manager", "Employee", "User"]


def _resolve_primary_role(user: User) -> str:
    names = user_role_names(user)
    for role_name in ROLE_PRECEDENCE:
        if role_name in names:
            return role_name
    return next(iter(sorted(names)), "User")


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    """Return role-appropriate summary counts from the database."""
    primary_role = _resolve_primary_role(current_user)

    if primary_role in ("Super Admin", "Admin"):
        base_filter = User.deleted_at.is_(None)
        total_users = db.scalar(select(func.count()).select_from(User).where(base_filter)) or 0
        active_users = (
            db.scalar(
                select(func.count()).select_from(User).where(base_filter, User.status == "active")
            )
            or 0
        )
        inactive_users = (
            db.scalar(
                select(func.count())
                .select_from(User)
                .where(base_filter, User.status == "inactive")
            )
            or 0
        )
        suspended_users = (
            db.scalar(
                select(func.count())
                .select_from(User)
                .where(base_filter, User.status == "suspended")
            )
            or 0
        )
        total_roles = db.scalar(select(func.count()).select_from(Role)) or 0
        total_permissions = db.scalar(select(func.count()).select_from(Permission)) or 0

        role_rows = db.execute(
            select(Role.name, func.count(UserRole.user_id))
            .outerjoin(UserRole, Role.id == UserRole.role_id)
            .outerjoin(User, (User.id == UserRole.user_id) & (User.deleted_at.is_(None)))
            .group_by(Role.id, Role.name)
            .order_by(Role.name)
        ).all()
        role_breakdown = [RoleCountItem(role=name, count=count) for name, count in role_rows]

        notes = [
            "All authentication and authorization checks are enforced on the FastAPI backend.",
            "Super Admin can dynamically adjust roles and permissions without redeployment."
            if primary_role == "Super Admin"
            else "Admin can manage standard user accounts and view roles/permissions.",
        ]
        return DashboardSummaryResponse(
            primary_role=primary_role,
            department=current_user.department,
            total_users=total_users,
            active_users=active_users,
            inactive_users=inactive_users,
            suspended_users=suspended_users,
            total_roles=total_roles,
            total_permissions=total_permissions,
            role_breakdown=role_breakdown,
            notes=notes,
        )

    if primary_role == "Manager":
        if not current_user.department:
            return DashboardSummaryResponse(
                primary_role=primary_role,
                department=None,
                team_size=0,
                active_users=0,
                inactive_users=0,
                suspended_users=0,
                notes=["No department is assigned to your account yet."],
            )

        dept_filter = (
            User.deleted_at.is_(None),
            User.department == current_user.department,
            ~User.roles.any(Role.name.in_(ELEVATED_ROLES)),
        )
        team_size = db.scalar(select(func.count()).select_from(User).where(*dept_filter)) or 0
        active_users = (
            db.scalar(
                select(func.count()).select_from(User).where(*dept_filter, User.status == "active")
            )
            or 0
        )
        inactive_users = (
            db.scalar(
                select(func.count())
                .select_from(User)
                .where(*dept_filter, User.status == "inactive")
            )
            or 0
        )
        suspended_users = (
            db.scalar(
                select(func.count())
                .select_from(User)
                .where(*dept_filter, User.status == "suspended")
            )
            or 0
        )
        return DashboardSummaryResponse(
            primary_role=primary_role,
            department=current_user.department,
            team_size=team_size,
            active_users=active_users,
            inactive_users=inactive_users,
            suspended_users=suspended_users,
            notes=[
                f"Department scope active: {current_user.department}.",
                "Managers can manage Employee and User accounts within their own department.",
            ],
        )

    if primary_role == "Employee":
        dept_peers = 0
        if current_user.department:
            dept_peers = (
                db.scalar(
                    select(func.count())
                    .select_from(User)
                    .where(
                        User.deleted_at.is_(None),
                        User.status == "active",
                        User.department == current_user.department,
                    )
                )
                or 0
            )
        return DashboardSummaryResponse(
            primary_role=primary_role,
            department=current_user.department,
            team_size=dept_peers,
            notes=[
                "Read-only employee summary for your account and department.",
                "Visit Profile to update your display name or change your password.",
            ],
        )

    return DashboardSummaryResponse(
        primary_role=primary_role,
        department=current_user.department,
        notes=[
            "Standard User workspace with access to your own profile and security settings.",
        ],
    )
