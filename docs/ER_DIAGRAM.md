# Database Schema & ER Diagram

PostgreSQL (hosted on **Neon**) managed via SQLAlchemy 2.x and Alembic migrations (`backend/alembic/versions/0e12c01c541e_initial_schema.py`).

```mermaid
erDiagram
    users {
        uuid id PK
        varchar(120) full_name
        varchar(255) email UK
        varchar(255) password_hash
        varchar(20) status "CHECK active|inactive|suspended"
        varchar(100) department "Nullable (Manager scope)"
        timestamptz deleted_at "Nullable (soft delete)"
        timestamptz created_at
        timestamptz updated_at
    }

    roles {
        uuid id PK
        varchar(50) name UK
        varchar(255) description
        boolean is_system
        timestamptz created_at
        timestamptz updated_at
    }

    permissions {
        uuid id PK
        varchar(100) code UK
        varchar(255) description
        boolean is_system
        timestamptz created_at
    }

    user_roles {
        uuid user_id PK, FK
        uuid role_id PK, FK
        timestamptz assigned_at
    }

    role_permissions {
        uuid role_id PK, FK
        uuid permission_id PK, FK
        timestamptz assigned_at
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        varchar(128) token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        uuid replaced_by_id FK
        timestamptz created_at
    }

    password_resets {
        uuid id PK
        uuid user_id FK
        varchar(128) token_hash UK
        timestamptz expires_at
        timestamptz used_at
        timestamptz created_at
    }

    users ||--o{ user_roles : "has"
    roles ||--o{ user_roles : "assigned to"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "belongs to"
    users ||--o{ refresh_tokens : "owns"
    refresh_tokens |o--o| refresh_tokens : "rotated to"
    users ||--o{ password_resets : "requests"
```

## Key Constraints & Security Design
- **Many-to-Many RBAC**: `user_roles` and `role_permissions` use composite primary keys `(user_id, role_id)` and `(role_id, permission_id)` with `ON DELETE CASCADE` foreign keys.
- **Database Integrity**: `users.email`, `roles.name`, `permissions.code`, `refresh_tokens.token_hash`, and `password_resets.token_hash` carry `UNIQUE` constraints; `users.status` is enforced by `CHECK (status IN ('active', 'inactive', 'suspended'))`.
- **Token Security**: Neither refresh tokens nor password reset tokens are ever stored in plaintext — only their SHA-256 digests (`token_hash`) are persisted.
- **Soft Delete**: `users.deleted_at` disables access immediately without breaking historical foreign-key references.
