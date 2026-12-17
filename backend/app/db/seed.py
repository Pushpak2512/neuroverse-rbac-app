from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.permission import Permission
from app.models.role import Role
from app.models.user import User


@dataclass(frozen=True)
class SeedResult:
    roles_created: int
    permissions_created: int
    users_created: int


SYSTEM_PERMISSIONS: list[tuple[str, str]] = [
    ("users.read", "View user accounts and details"),
    ("users.create", "Create new user accounts"),
    ("users.update", "Update user account details"),
    ("users.delete", "Soft-delete user accounts"),
    ("users.manage_status", "Activate, deactivate, or suspend user accounts"),
    ("users.assign_roles", "Assign or change roles on user accounts"),
    ("roles.read", "View roles and assigned permissions"),
    ("roles.create", "Create new custom roles"),
    ("roles.update", "Update role names and descriptions"),
    ("roles.delete", "Delete non-system roles"),
    ("roles.assign_permissions", "Assign or remove permissions for roles"),
    ("permissions.read", "View available permissions"),
    ("permissions.create", "Create new permission definitions"),
    ("permissions.update", "Update permission descriptions"),
    ("permissions.delete", "Delete non-system permissions"),
    ("reports.read", "View organization or department reports"),
    ("dashboard.super_admin", "Access Super Admin dashboard"),
    ("dashboard.admin", "Access Admin dashboard"),
    ("dashboard.manager", "Access Manager dashboard"),
    ("dashboard.employee", "Access Employee dashboard"),
    ("dashboard.user", "Access User dashboard"),
]

SYSTEM_ROLES: list[tuple[str, str]] = [
    ("Super Admin", "Full access to all modules, including role and permission management"),
    ("Admin", "Manage users and view roles/permissions; expandable dynamically"),
    ("Manager", "View and manage non-admin users within the same department; view reports"),
    ("Employee", "Employee dashboard and own profile access"),
    ("User", "Basic user dashboard and own profile access"),
]

DEFAULT_ROLE_PERMISSIONS: dict[str, list[str]] = {
    "Super Admin": [code for code, _ in SYSTEM_PERMISSIONS],
    "Admin": [
        "users.read",
        "users.create",
        "users.update",
        "users.delete",
        "users.manage_status",
        "users.assign_roles",
        "roles.read",
        "permissions.read",
        "reports.read",
        "dashboard.admin",
    ],
    "Manager": [
        "users.read",
        "users.create",
        "users.update",
        "users.manage_status",
        "reports.read",
        "dashboard.manager",
    ],
    "Employee": ["dashboard.employee"],
    "User": ["dashboard.user"],
}


def seed_database(db: Session, settings: Settings) -> SeedResult:
    """Idempotently seed core permissions, roles, Super Admin, and demo accounts."""
    if not settings.SUPER_ADMIN_EMAIL.strip() or not settings.SUPER_ADMIN_PASSWORD:
        raise ValueError("SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be set in environment.")
    if not settings.DEMO_USER_PASSWORD:
        raise ValueError("DEMO_USER_PASSWORD must be set in environment.")

    permissions_created = 0
    permissions_by_code: dict[str, Permission] = {
        p.code: p for p in db.scalars(select(Permission)).all()
    }
    for code, description in SYSTEM_PERMISSIONS:
        if code not in permissions_by_code:
            perm = Permission(code=code, description=description, is_system=True)
            db.add(perm)
            permissions_by_code[code] = perm
            permissions_created += 1

    db.flush()

    roles_created = 0
    roles_by_name: dict[str, Role] = {r.name: r for r in db.scalars(select(Role)).all()}
    for role_name, description in SYSTEM_ROLES:
        role = roles_by_name.get(role_name)
        is_new = role is None
        if is_new:
            role = Role(name=role_name, description=description, is_system=True)
            db.add(role)
            roles_by_name[role_name] = role
            roles_created += 1
            db.flush()

        # Assign default permissions only when a role is newly created (or keep Super Admin full)
        if is_new or role_name == "Super Admin":
            existing_codes = {p.code for p in role.permissions}
            for perm_code in DEFAULT_ROLE_PERMISSIONS[role_name]:
                if perm_code not in existing_codes:
                    role.permissions.append(permissions_by_code[perm_code])

    db.flush()

    # Clean up legacy .local demo accounts from M1 (EmailStr rejects .local reserved domains)
    legacy_emails = [
        "admin@neuroverse.local",
        "manager@neuroverse.local",
        "employee@neuroverse.local",
        "user@neuroverse.local",
    ]
    for legacy_email in legacy_emails:
        legacy_user = db.scalar(select(User).where(User.email == legacy_email))
        if legacy_user is not None:
            db.delete(legacy_user)
    db.flush()

    demo_accounts = [
        (
            settings.SUPER_ADMIN_NAME.strip() or "Super Admin",
            settings.SUPER_ADMIN_EMAIL.strip().lower(),
            settings.SUPER_ADMIN_PASSWORD,
            "Super Admin",
            "Executive",
        ),
        (
            "Demo Admin",
            "admin@neuroverse.dev",
            settings.DEMO_USER_PASSWORD,
            "Admin",
            "Operations",
        ),
        (
            "Demo Manager",
            "manager@neuroverse.dev",
            settings.DEMO_USER_PASSWORD,
            "Manager",
            "Engineering",
        ),
        (
            "Demo Employee",
            "employee@neuroverse.dev",
            settings.DEMO_USER_PASSWORD,
            "Employee",
            "Engineering",
        ),
        (
            "Demo User",
            "user@neuroverse.dev",
            settings.DEMO_USER_PASSWORD,
            "User",
            None,
        ),
    ]

    users_created = 0
    for full_name, email, plain_password, role_name, department in demo_accounts:
        existing_user = db.scalar(select(User).where(User.email == email))
        if existing_user is None:
            user = User(
                full_name=full_name,
                email=email,
                password_hash=hash_password(plain_password),
                status="active",
                department=department,
            )
            user.roles.append(roles_by_name[role_name])
            db.add(user)
            users_created += 1

    db.commit()
    return SeedResult(
        roles_created=roles_created,
        permissions_created=permissions_created,
        users_created=users_created,
    )


def main() -> None:
    settings = get_settings()
    with SessionLocal() as db:
        result = seed_database(db, settings)
    print(
        f"Seed complete: roles_created={result.roles_created}, "
        f"permissions_created={result.permissions_created}, "
        f"users_created={result.users_created}"
    )


if __name__ == "__main__":
    main()
