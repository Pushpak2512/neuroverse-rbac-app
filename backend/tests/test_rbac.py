from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.permission import Permission
from app.models.role import Role
from app.models.user import User


def _login(client: TestClient, email: str, password: str) -> tuple[dict[str, str], dict]:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    data = res.json()
    return {"Authorization": f"Bearer {data['access_token']}"}, data["user"]


def test_scenario_10_and_11_role_access_matrix_and_401_403(
    client: TestClient, test_settings: Settings
) -> None:
    # Unauthenticated direct calls return 401
    assert client.get("/api/users").status_code == 401
    assert client.get("/api/roles").status_code == 401
    assert client.get("/api/permissions").status_code == 401
    assert client.get("/api/profile").status_code == 401
    assert client.get("/api/dashboard/summary").status_code == 401

    sa_headers, _ = _login(
        client, test_settings.SUPER_ADMIN_EMAIL, test_settings.SUPER_ADMIN_PASSWORD
    )
    admin_headers, _ = _login(client, "admin@neuroverse.dev", test_settings.DEMO_USER_PASSWORD)
    mgr_headers, _ = _login(client, "manager@neuroverse.dev", test_settings.DEMO_USER_PASSWORD)
    emp_headers, _ = _login(client, "employee@neuroverse.dev", test_settings.DEMO_USER_PASSWORD)
    user_headers, _ = _login(client, "user@neuroverse.dev", test_settings.DEMO_USER_PASSWORD)

    # Super Admin has full access
    assert client.get("/api/users", headers=sa_headers).status_code == 200
    assert client.get("/api/roles", headers=sa_headers).status_code == 200
    assert client.get("/api/permissions", headers=sa_headers).status_code == 200
    assert client.get("/api/dashboard/summary", headers=sa_headers).json()["primary_role"] == "Super Admin"

    # Admin can manage users and view roles/permissions, but cannot create/delete roles or permissions
    assert client.get("/api/users", headers=admin_headers).status_code == 200
    assert client.get("/api/roles", headers=admin_headers).status_code == 200
    assert client.get("/api/permissions", headers=admin_headers).status_code == 200
    assert (
        client.post("/api/roles", headers=admin_headers, json={"name": "Blocked"}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/permissions", headers=admin_headers, json={"code": "blocked.perm"}
        ).status_code
        == 403
    )

    # Manager can list dept users, cannot access roles or permissions
    assert client.get("/api/users", headers=mgr_headers).status_code == 200
    assert client.get("/api/roles", headers=mgr_headers).status_code == 403
    assert client.get("/api/permissions", headers=mgr_headers).status_code == 403
    assert client.get("/api/dashboard/summary", headers=mgr_headers).json()["primary_role"] == "Manager"

    # Employee & User can access own profile & dashboard, blocked from management APIs
    for hdrs, expected_role in ((emp_headers, "Employee"), (user_headers, "User")):
        assert client.get("/api/profile", headers=hdrs).status_code == 200
        assert client.get("/api/dashboard/summary", headers=hdrs).json()["primary_role"] == expected_role
        assert client.get("/api/users", headers=hdrs).status_code == 403
        assert client.get("/api/roles", headers=hdrs).status_code == 403
        assert client.get("/api/permissions", headers=hdrs).status_code == 403


def test_scenario_12_user_crud_filters_status_and_soft_delete(
    client: TestClient, seeded_db: Session, test_settings: Settings
) -> None:
    admin_headers, _ = _login(client, "admin@neuroverse.dev", test_settings.DEMO_USER_PASSWORD)
    user_role = seeded_db.scalar(select(Role).where(Role.name == "User"))
    assert user_role is not None

    # Create user
    create_res = client.post(
        "/api/users",
        headers=admin_headers,
        json={
            "full_name": "Created Worker",
            "email": "worker@neuroverse.dev",
            "password": "WorkerPassword1!",
            "status": "active",
            "department": "Sales",
            "role_ids": [str(user_role.id)],
        },
    )
    assert create_res.status_code == 201
    created_id = create_res.json()["id"]

    # Search, filter & paginate (including case-insensitive department filter)
    search_res = client.get("/api/users?search=worker&page=1&page_size=5", headers=admin_headers)
    assert search_res.status_code == 200
    assert search_res.json()["total"] == 1
    assert search_res.json()["items"][0]["department"] == "Sales"

    dept_res = client.get("/api/users?department=sal", headers=admin_headers)
    assert dept_res.status_code == 200
    assert dept_res.json()["total"] == 1
    assert dept_res.json()["items"][0]["email"] == "worker@neuroverse.dev"

    # Detail & Update
    detail_res = client.get(f"/api/users/{created_id}", headers=admin_headers)
    assert detail_res.status_code == 200

    update_res = client.patch(
        f"/api/users/{created_id}",
        headers=admin_headers,
        json={"full_name": "Updated Worker", "department": "Marketing"},
    )
    assert update_res.status_code == 200
    assert update_res.json()["full_name"] == "Updated Worker"
    assert update_res.json()["department"] == "Marketing"

    # Suspend & reactivate
    suspend_res = client.patch(
        f"/api/users/{created_id}/status",
        headers=admin_headers,
        json={"status": "suspended"},
    )
    assert suspend_res.status_code == 200
    assert suspend_res.json()["status"] == "suspended"

    activate_res = client.patch(
        f"/api/users/{created_id}/status",
        headers=admin_headers,
        json={"status": "active"},
    )
    assert activate_res.status_code == 200
    assert activate_res.json()["status"] == "active"

    # Worker logs in, then soft-delete immediately invalidates their active session
    worker_headers, _ = _login(client, "worker@neuroverse.dev", "WorkerPassword1!")
    assert client.get("/api/auth/me", headers=worker_headers).status_code == 200

    del_res = client.delete(f"/api/users/{created_id}", headers=admin_headers)
    assert del_res.status_code == 200
    assert client.get(f"/api/users/{created_id}", headers=admin_headers).status_code == 404
    assert client.get("/api/auth/me", headers=worker_headers).status_code == 401


def test_scenario_13_dynamic_roles_and_permissions_without_redeploy(
    client: TestClient, seeded_db: Session, test_settings: Settings
) -> None:
    sa_headers, _ = _login(
        client, test_settings.SUPER_ADMIN_EMAIL, test_settings.SUPER_ADMIN_PASSWORD
    )
    user_headers, user_me = _login(client, "user@neuroverse.dev", test_settings.DEMO_USER_PASSWORD)

    # Initially Demo User cannot call /api/users
    assert client.get("/api/users", headers=user_headers).status_code == 403

    # Create custom permission and custom role
    perm_res = client.post(
        "/api/permissions",
        headers=sa_headers,
        json={"code": "reports.export", "description": "Export CSV reports"},
    )
    assert perm_res.status_code == 201
    custom_perm_id = perm_res.json()["id"]

    users_read_perm = seeded_db.scalar(select(Permission).where(Permission.code == "users.read"))
    assert users_read_perm is not None

    role_res = client.post(
        "/api/roles",
        headers=sa_headers,
        json={
            "name": "Auditor",
            "description": "Read-only auditor",
            "permission_ids": [custom_perm_id],
        },
    )
    assert role_res.status_code == 201
    auditor_role_id = role_res.json()["id"]

    # Assign Auditor role to Demo User
    assign_role_res = client.put(
        f"/api/users/{user_me['id']}/roles",
        headers=sa_headers,
        json={"role_ids": [auditor_role_id]},
    )
    assert assign_role_res.status_code == 200

    # Dynamically grant users.read to Auditor -> takes effect immediately on existing JWT!
    grant_res = client.put(
        f"/api/roles/{auditor_role_id}/permissions",
        headers=sa_headers,
        json={"permission_ids": [custom_perm_id, str(users_read_perm.id)]},
    )
    assert grant_res.status_code == 200
    assert client.get("/api/users", headers=user_headers).status_code == 200

    # Dynamically remove users.read from Auditor -> immediately 403!
    revoke_res = client.put(
        f"/api/roles/{auditor_role_id}/permissions",
        headers=sa_headers,
        json={"permission_ids": [custom_perm_id]},
    )
    assert revoke_res.status_code == 200
    assert client.get("/api/users", headers=user_headers).status_code == 403

    # Core system role & permission protections
    system_role = seeded_db.scalar(select(Role).where(Role.name == "User"))
    assert system_role is not None
    assert client.delete(f"/api/roles/{system_role.id}", headers=sa_headers).status_code == 403
    assert (
        client.patch(
            f"/api/roles/{system_role.id}", headers=sa_headers, json={"name": "Renamed"}
        ).status_code
        == 403
    )

    assert client.delete(f"/api/permissions/{users_read_perm.id}", headers=sa_headers).status_code == 403
    assert (
        client.patch(
            f"/api/permissions/{users_read_perm.id}",
            headers=sa_headers,
            json={"code": "users.renamed"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/permissions/{users_read_perm.id}",
            headers=sa_headers,
            json={"description": "Updated description"},
        ).status_code
        == 200
    )

    # Custom role delete blocked while assigned, succeeds after unassigning; custom perm full CRUD
    assert client.delete(f"/api/roles/{auditor_role_id}", headers=sa_headers).status_code == 409
    assert (
        client.put(
            f"/api/users/{user_me['id']}/roles",
            headers=sa_headers,
            json={"role_ids": [str(system_role.id)]},
        ).status_code
        == 200
    )
    assert client.delete(f"/api/roles/{auditor_role_id}", headers=sa_headers).status_code == 200
    assert (
        client.patch(
            f"/api/permissions/{custom_perm_id}",
            headers=sa_headers,
            json={"code": "reports.export_csv", "description": "Renamed custom perm"},
        ).status_code
        == 200
    )
    assert client.delete(f"/api/permissions/{custom_perm_id}", headers=sa_headers).status_code == 200


def test_scenario_15_privilege_escalation_and_manager_department_scope(
    client: TestClient, seeded_db: Session, test_settings: Settings
) -> None:
    sa_headers, sa_me = _login(
        client, test_settings.SUPER_ADMIN_EMAIL, test_settings.SUPER_ADMIN_PASSWORD
    )
    admin_headers, admin_me = _login(client, "admin@neuroverse.dev", test_settings.DEMO_USER_PASSWORD)
    mgr_headers, _ = _login(client, "manager@neuroverse.dev", test_settings.DEMO_USER_PASSWORD)

    super_admin_role = seeded_db.scalar(select(Role).where(Role.name == "Super Admin"))
    admin_role = seeded_db.scalar(select(Role).where(Role.name == "Admin"))
    manager_role = seeded_db.scalar(select(Role).where(Role.name == "Manager"))
    employee_role = seeded_db.scalar(select(Role).where(Role.name == "Employee"))
    user_role = seeded_db.scalar(select(Role).where(Role.name == "User"))
    assert all([super_admin_role, admin_role, manager_role, employee_role, user_role])

    demo_user = seeded_db.scalar(select(User).where(User.email == "user@neuroverse.dev"))
    demo_emp = seeded_db.scalar(select(User).where(User.email == "employee@neuroverse.dev"))
    demo_admin = seeded_db.scalar(select(User).where(User.email == "admin@neuroverse.dev"))
    assert demo_user and demo_emp and demo_admin

    # 1. Admin cannot assign Super Admin role or edit/suspend/delete Super Admin account
    assert (
        client.post(
            "/api/users",
            headers=admin_headers,
            json={
                "full_name": "Illegal SA",
                "email": "illegalsa@neuroverse.dev",
                "password": "StrongPassword1!",
                "role_ids": [str(super_admin_role.id)],
            },
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/users/{demo_user.id}/roles",
            headers=admin_headers,
            json={"role_ids": [str(super_admin_role.id)]},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/users/{sa_me['id']}", headers=admin_headers, json={"full_name": "Hacked"}
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/users/{sa_me['id']}/status",
            headers=admin_headers,
            json={"status": "suspended"},
        ).status_code
        == 403
    )
    assert client.delete(f"/api/users/{sa_me['id']}", headers=admin_headers).status_code == 403

    # 2. Admin cannot modify own roles or own status; Profile rejects role/status/dept tampering
    assert (
        client.put(
            f"/api/users/{admin_me['id']}/roles",
            headers=admin_headers,
            json={"role_ids": [str(user_role.id)]},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            "/api/profile",
            headers=admin_headers,
            json={"full_name": "Self", "department": "HackedDept"},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/profile",
            headers=admin_headers,
            json={"full_name": "Admin Updated"},
        ).status_code
        == 200
    )

    # 3. Admin granted roles.assign_permissions cannot grant permissions they do not hold
    assign_perm = seeded_db.scalar(
        select(Permission).where(Permission.code == "roles.assign_permissions")
    )
    roles_delete_perm = seeded_db.scalar(
        select(Permission).where(Permission.code == "roles.delete")
    )
    assert assign_perm and roles_delete_perm
    admin_role.permissions.append(assign_perm)
    seeded_db.commit()

    assert (
        client.put(
            f"/api/roles/{user_role.id}/permissions",
            headers=admin_headers,
            json={"permission_ids": [str(roles_delete_perm.id)]},
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/roles/{super_admin_role.id}/permissions",
            headers=admin_headers,
            json={"permission_ids": [str(assign_perm.id)]},
        ).status_code
        == 403
    )

    # Manager department scope (Engineering) & assignable roles check
    mgr_assignable = client.get("/api/users/meta/assignable-roles", headers=mgr_headers)
    assert mgr_assignable.status_code == 200
    assert {r["name"] for r in mgr_assignable.json()} == {"Employee", "User"}

    admin_assignable = client.get("/api/users/meta/assignable-roles", headers=admin_headers)
    assert admin_assignable.status_code == 200
    assert "Super Admin" not in {r["name"] for r in admin_assignable.json()}

    mgr_list = client.get("/api/users", headers=mgr_headers)
    assert mgr_list.status_code == 200
    emails_visible = {item["email"] for item in mgr_list.json()["items"]}
    assert "employee@neuroverse.dev" in emails_visible
    assert "admin@neuroverse.dev" not in emails_visible
    assert test_settings.SUPER_ADMIN_EMAIL not in emails_visible
    assert "user@neuroverse.dev" not in emails_visible

    # Manager cannot view Admin or out-of-department user
    assert client.get(f"/api/users/{demo_admin.id}", headers=mgr_headers).status_code == 403
    assert client.get(f"/api/users/{demo_user.id}", headers=mgr_headers).status_code == 403

    # Manager can create Employee in Engineering, blocked from other dept or Manager/Admin role
    assert (
        client.post(
            "/api/users",
            headers=mgr_headers,
            json={
                "full_name": "Eng Intern",
                "email": "intern@neuroverse.dev",
                "password": "StrongPassword1!",
                "department": "Engineering",
                "role_ids": [str(employee_role.id)],
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/users",
            headers=mgr_headers,
            json={
                "full_name": "Other Dept",
                "email": "other@neuroverse.dev",
                "password": "StrongPassword1!",
                "department": "Sales",
                "role_ids": [str(user_role.id)],
            },
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/users",
            headers=mgr_headers,
            json={
                "full_name": "Peer Manager",
                "email": "peermgr@neuroverse.dev",
                "password": "StrongPassword1!",
                "department": "Engineering",
                "role_ids": [str(manager_role.id)],
            },
        ).status_code
        == 403
    )

    # Manager with no department sees 0 users and cannot create users
    mgr_user = seeded_db.scalar(select(User).where(User.email == "manager@neuroverse.dev"))
    assert mgr_user is not None
    mgr_user.department = None
    seeded_db.commit()

    empty_list = client.get("/api/users", headers=mgr_headers)
    assert empty_list.status_code == 200
    assert empty_list.json()["total"] == 0
    assert (
        client.post(
            "/api/users",
            headers=mgr_headers,
            json={
                "full_name": "No Dept Create",
                "email": "nodept@neuroverse.dev",
                "password": "StrongPassword1!",
                "role_ids": [str(user_role.id)],
            },
        ).status_code
        == 403
    )
