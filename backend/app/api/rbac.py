from fastapi import HTTPException, status

from app.api.deps import get_user_permission_codes
from app.models.role import Role
from app.models.user import User

SUPER_ADMIN_ROLE = "Super Admin"
ADMIN_ROLE = "Admin"
MANAGER_ALLOWED_TARGET_ROLES = {"Employee", "User"}
ELEVATED_ROLES = {SUPER_ADMIN_ROLE, ADMIN_ROLE}


def user_role_names(user: User) -> set[str]:
    """Return the set of role names assigned to a user."""
    return {role.name for role in user.roles}


def is_super_admin(user: User) -> bool:
    return SUPER_ADMIN_ROLE in user_role_names(user)


def is_admin(user: User) -> bool:
    return ADMIN_ROLE in user_role_names(user)


def is_manager_scoped(user: User) -> bool:
    """True for non-Admin/non-Super-Admin callers (e.g. Manager) who are department-scoped."""
    return not is_super_admin(user) and not is_admin(user)


def ensure_can_view_user(actor: User, target: User) -> None:
    """Enforce read visibility scope (Managers see same-department non-admin users only)."""
    if not is_manager_scoped(actor):
        return

    if not actor.department:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Managers without an assigned department cannot access user records.",
        )

    if user_role_names(target) & ELEVATED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot access Admin or Super Admin accounts.",
        )

    if target.department != actor.department:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Managers can only access users within their own department.",
        )


def ensure_can_manage_target_user(
    actor: User,
    target: User,
    *,
    allow_self: bool = True,
) -> None:
    """Prevent modifying Super Admin accounts, cross-department users, or restricted self-edits."""
    if not allow_self and actor.id == target.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot perform this action on your own account.",
        )

    target_roles = user_role_names(target)
    if SUPER_ADMIN_ROLE in target_roles and not is_super_admin(actor):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Super Admin can modify Super Admin accounts.",
        )

    if is_manager_scoped(actor):
        ensure_can_view_user(actor, target)


def ensure_can_assign_roles(actor: User, requested_roles: list[Role]) -> None:
    """Prevent privilege escalation when assigning roles on user create/update."""
    requested_names = {role.name for role in requested_roles}

    if SUPER_ADMIN_ROLE in requested_names and not is_super_admin(actor):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Super Admin can assign the Super Admin role.",
        )

    if is_manager_scoped(actor):
        disallowed = requested_names - MANAGER_ALLOWED_TARGET_ROLES
        if disallowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Managers can only assign Employee or User roles.",
            )


def resolve_department_for_create(actor: User, requested_department: str | None) -> str | None:
    """Enforce department scoping for Managers creating new users."""
    if not is_manager_scoped(actor):
        return requested_department

    if not actor.department:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Managers without an assigned department cannot create users.",
        )

    if requested_department is not None and requested_department != actor.department:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Managers can only create users within their own department.",
        )

    return actor.department


def ensure_can_grant_permissions(actor: User, target_permissions: list) -> None:
    """Prevent non-Super-Admins from granting permissions they do not hold."""
    if is_super_admin(actor):
        return

    actor_codes = set(get_user_permission_codes(actor))
    requested_codes = {perm.code for perm in target_permissions}
    missing = sorted(requested_codes - actor_codes)
    if missing:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"You cannot grant permissions you do not hold: {', '.join(missing)}",
        )
