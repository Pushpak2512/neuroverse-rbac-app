# NeuroVerse Authentication & RBAC Portal

Full-stack web application implementing **Authentication** and **Dynamic Role-Based Access Control (RBAC)** built for NeuroVerse Software Solutions LLP.

All authentication, account-status enforcement (`active`, `inactive`, `suspended`), role-permission checks, privilege-escalation protections, and department scoping are enforced on the **FastAPI backend**. The React frontend enforces UI visibility and route guards strictly as a UX layer.

---

## Live Links & API Docs

- **Live Frontend (Vercel):** https://neuroverse-rbac-app.vercel.app
- **Live Backend API (Render):** https://neuroverse-rbac-api.onrender.com
- **Interactive Swagger / OpenAPI Docs:** https://neuroverse-rbac-api.onrender.com/api/docs (also reachable via Vercel rewrite at `https://neuroverse-rbac-app.vercel.app/api/docs`)
- **GitHub Repository:** https://github.com/Pushpak2512/neuroverse-rbac-app

> **Free Hosting Note:** The backend and database run on free hosting tiers (Render + Neon). Free Render instances spin down after idle periods, so the **first request after inactivity may take 30–50 seconds** while the service wakes up. Subsequent requests are fast.

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, React Router v7, Lucide Icons |
| **Backend** | Python 3.13, FastAPI, Pydantic v2 (`EmailStr`), SlowAPI (rate limiting) |
| **Database & ORM** | PostgreSQL (hosted on **Neon**), SQLAlchemy 2.x, Alembic migrations, `psycopg[binary]` |
| **Security & Auth** | Argon2id password hashing (`pwdlib[argon2]`), PyJWT (15-min access JWT in memory), SHA-256 hashed opaque refresh tokens in `HttpOnly` cookies with rotation & reuse detection |
| **Email** | Brevo HTTPS REST API (`BREVO_API_KEY`, works over port `443` on Render free tier) + SMTP (`smtplib` STARTTLS/SSL for local dev) |
| **Hosting** | Vercel (frontend + `/api/*` first-party rewrite), Render (FastAPI), Neon (PostgreSQL) |

---

## Project Structure

```text
neuroverse-rbac-app/
├── vercel.json                        # Proxies /api/* to Render so refresh cookies are first-party
├── docs/
│   ├── ER_DIAGRAM.md                  # Mermaid ER diagram & database constraints
│   ├── TEST_RESULTS.md                # All 16 Section 8 scenarios mapped to pytest & UI checks
│   ├── DEMO_NOTES.md                  # Milestone summaries & interview Q&A prep
│   └── screenshots/                   # Screenshots checklist & captures
├── backend/
│   ├── .env.example
│   ├── requirements.txt               # Pinned Python dependencies
│   ├── alembic.ini
│   ├── alembic/                       # Database migrations
│   ├── app/
│   │   ├── main.py                    # FastAPI app, CORS, SlowAPI, routers, /api/health
│   │   ├── core/                      # config.py, security.py, email.py, rate_limit.py
│   │   ├── db/                        # base.py, session.py, seed.py
│   │   ├── models/                    # user, role, permission, refresh_token, password_reset
│   │   ├── schemas/                   # Pydantic request/response schemas
│   │   └── api/
│   │       ├── deps.py                # get_current_user & require_permission(...)
│   │       ├── rbac.py                # Anti-escalation & Manager department scope rules
│   │       └── routes/                # auth, profile, dashboard, users, roles, permissions
│   └── tests/                         # Pytest suite (26 automated tests)
└── frontend/
    ├── .env.example
    └── src/
        ├── api/                       # client.ts (shared refresh retry), auth, users, roles, permissions, profile, dashboard
        ├── context/AuthContext.tsx    # Session restore via /api/auth/refresh & RBAC helpers
        ├── components/                # AppLayout, ProtectedRoute, PermissionGate, Modal, PasswordInput, StatusBadge
        ├── pages/                     # Login, Register, Forgot/Reset Password, Role Dashboards, Users, Roles, Permissions, Profile, 403
        ├── types/                     # TypeScript interfaces
        └── utils/validators.ts        # Client-side form validation
```

---

## Security & RBAC Highlights

- **Zero hardcoded credentials or runtime permissions:** Roles, permissions, and mappings live in PostgreSQL (`roles`, `permissions`, `user_roles`, `role_permissions`) and are initialized via `python -m app.db.seed`.
- **Immediate permission & status enforcement:** `get_current_user` reloads the user's current `status`, `roles`, and `permissions` from the DB on every protected request — suspending a user or toggling a role's permissions takes effect immediately without redeployment.
- **Refresh cookie security:** Refresh tokens are cryptographically random, stored as SHA-256 hashes in `refresh_tokens`, sent in `HttpOnly`, `SameSite=Lax` cookies (`Secure` controlled by `COOKIE_SECURE`), rotated on every `/api/auth/refresh`, and revoked on `/logout`, soft delete, suspension, or password reset.
- **Privilege escalation prevention:**
  - Admins cannot assign/remove `Super Admin`, edit/delete/suspend `Super Admin` accounts, or grant permissions they do not hold.
  - Managers are scoped to their own `department` and can only view/create/manage `Employee` and `User` accounts (Managers with no department see 0 users).
  - Self-service `PATCH /api/profile` uses `extra="forbid"` so users can only edit `full_name` (never `roles`, `status`, or `department`).
  - Core system roles and core system permission codes cannot be renamed or deleted.
- **Brute-force & enumeration defense:** `slowapi` rate-limits `/api/auth/login` (`10/min`), `/api/auth/forgot-password` (`5/min`), and `/api/auth/reset-password` (`5/min`); `/forgot-password` returns an identical `200` message regardless of email existence.

---

## Environment Variables

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env` for local development. **Never commit `.env` files.**

### Backend (`backend/.env`)

| Variable | Description | Example / Default |
|---|---|---|
| `ENVIRONMENT` | Runtime mode | `development` / `production` |
| `DATABASE_URL` | PostgreSQL connection string (Neon/Postgres) | `postgresql+psycopg://...` |
| `CORS_ORIGINS` | Allowed frontend origin(s), comma-separated | `http://localhost:5173` |
| `COOKIE_SECURE` | Set `true` under HTTPS (production), `false` locally | `false` |
| `JWT_SECRET_KEY` | Signing secret for HS256 access tokens (`openssl rand -hex 32`) | *(random 64-char hex)* |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access JWT lifetime | `15` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh cookie lifetime | `7` |
| `RESET_TOKEN_EXPIRE_MINUTES` | Password reset link lifetime | `10` |
| `FRONTEND_URL` | Base URL used inside password reset emails | `http://localhost:5173` |
| `BREVO_API_KEY` | Brevo Transactional Email API key (HTTPS port `443`, required on Render free tier where outbound SMTP ports are blocked) | *(optional locally, set on Render)* |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Sender address (`SMTP_FROM`) and local SMTP settings (Gmail App Password on port `587`) | `smtp.gmail.com`, `587` |
| `SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` | Initial Super Admin seeded by `app.db.seed` | *(set in `.env`)* |
| `DEMO_USER_PASSWORD` | Password assigned to seeded demo accounts (`Admin`, `Manager`, `Employee`, `User`) | `DemoUser123!` |

### Frontend (`frontend/.env`)

| Variable | Description | Default |
|---|---|---|
| `VITE_API_BASE_URL` | API base path (proxied via Vite in dev and `vercel.json` in prod) | `/api` |

---

## Local Setup & Run Instructions

### 1. Backend

```zsh
cd backend
python3.13 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Edit backend/.env with your Neon dev DATABASE_URL, JWT_SECRET_KEY, SUPER_ADMIN_*, DEMO_USER_PASSWORD, and SMTP_*

alembic upgrade head
python -m app.db.seed
uvicorn app.main:app --reload --port 8000
```

API docs locally: `http://127.0.0.1:8000/api/docs`

### 2. Frontend

```zsh
cd frontend
npm install
cp .env.example .env
npm run dev
```

Frontend locally: `http://localhost:5173` (Vite proxies `/api/*` to `http://127.0.0.1:8000`).

### 3. Run Automated Tests

```zsh
cd backend
.venv/bin/pytest -v
```

Current suite result: **26 passed** covering all 16 Section 8 scenarios (see [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md)).

---

## Sample / Demo Login Credentials

Seeded idempotently by `python -m app.db.seed`:

| Role | Email | Password Source | Scope / Notes |
|---|---|---|---|
| **Super Admin** | Value of `SUPER_ADMIN_EMAIL` | Value of `SUPER_ADMIN_PASSWORD` | Full system access (users, roles, permissions) |
| **Admin** | `admin@neuroverse.dev` | `DEMO_USER_PASSWORD` (`DemoUser123!` in `.env.example`) | Manage non-Super-Admin users; view roles & permissions |
| **Manager** | `manager@neuroverse.dev` | `DEMO_USER_PASSWORD` | Manage `Employee`/`User` accounts in `Engineering` department |
| **Employee** | `employee@neuroverse.dev` | `DEMO_USER_PASSWORD` | Employee dashboard (`Engineering` dept) & own profile |
| **User** | `user@neuroverse.dev` | `DEMO_USER_PASSWORD` | Basic user dashboard & own profile |

---

## Working Decisions & Assumptions

1. **Manager scope:** Added a nullable `department` column on `users`. A Manager can view, create (`Employee`/`User` roles only), update, and manage status only for non-admin users in the same `department`. A Manager with no assigned department sees 0 users and cannot create users.
2. **Employee dashboard:** Displays the Employee's own profile summary and read-only department peer count.
3. **Admin scope:** Holds user-management permissions by default (excluding `Super Admin` accounts) and read access to roles/permissions; Super Admin can dynamically grant additional permissions.
4. **Refresh token persistence:** Added a `refresh_tokens` table storing SHA-256 hashes so logout, password reset, soft deletion, and account suspension invalidate sessions immediately, with rotation & reuse detection.
5. **Email delivery:** Render free-tier web services block outbound SMTP ports (`25`, `465`, `587`). Therefore `app/core/email.py` sends via **Brevo's HTTPS REST API** (`443`) when `BREVO_API_KEY` is configured (in production), and falls back to Gmail SMTP (`587`) for local development.
6. **Permission CRUD protection:** Full CRUD is enabled for custom permissions, while core seeded system roles and system permission codes cannot be renamed or deleted.
7. **Self-registration & profile:** Newly self-registered users start as `active` with the `User` role; `department` is read-only for users on `/profile`.
8. **Demo email domain:** Demo seed accounts use `@neuroverse.dev` because Pydantic's `EmailStr` (`email-validator`) rejects reserved `.local` domains.

---

## Documentation Links

- [Database ER Diagram](docs/ER_DIAGRAM.md)
- [Test Results (All 16 Scenarios)](docs/TEST_RESULTS.md)
- [Demo Prep Notes & Interview Q&A](docs/DEMO_NOTES.md)
- [Screenshots Checklist](docs/screenshots/README.md)
