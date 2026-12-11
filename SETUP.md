# Setup: installing dependencies

## Required tools
| Tool | Version | Check |
|---|---|---|
| Git | any recent | `git --version` |
| Python | 3.12 | `python --version` |
| Node.js | 22 LTS | `node --version` |
| Docker Desktop | any recent | `docker --version` |
| GitHub CLI (optional, handy) | any | `gh --version` |

## Clone
```bash
git clone https://github.com/Andrei-Borta/fleet-management.git
cd fleet-management
```

## Backend
```bash
cd backend
python -m venv .venv
# Windows (PowerShell):  .venv\Scripts\Activate.ps1
# macOS/Linux:           source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
```
Add a runtime dependency with `pip install X`, then pin it in `requirements.txt` (dev-only tools go in `requirements-dev.txt`).

## Frontend
```bash
cd frontend
npm ci
npx playwright install chromium     # browsers for the E2E tests
```
Add a dependency with `npm install X` (commit `package-lock.json`). Always use `npm ci` for clean installs.
Angular CLI usage analytics are disabled for the project (`"analytics": false` in `angular.json`). Never commit an `"analytics": "<id>"` value.

## Database
```bash
docker compose up -d db      # Postgres 16 on localhost:5432, user/pass/db = fleet
```

## Demo sign-in

After running `alembic upgrade head` and `python seed.py` from `backend/`, sign in with one of
these local demo accounts:

| Role | Email | Password |
|---|---|---|
| Fleet manager | `fleet@demo.ro` | `DemoFleet123!` |
| Site manager | `site@demo.ro` | `DemoFleet123!` |
| Mechanic | `mechanic@demo.ro` | `DemoFleet123!` |
| Operator | `operator@demo.ro` | `DemoFleet123!` |

These credentials are for local demonstrations only. Existing accounts are not overwritten when
the seed is rerun.

Copy `backend/.env.example` to `backend/.env` if you have not already done so, and
set `JWT_SECRET` to a strong, unique secret outside local development. The example
value is for development only.

`POST /api/v1/auth/login` accepts JSON with `email` and `password`, and returns an
`access_token` and `token_type`. Send `Authorization: Bearer <access_token>` to
`GET /api/v1/auth/me` and other API endpoints. Authentication is required for API
requests except login; the old `X-Role` header no longer grants access. Sign in through
the frontend login page to use the application.
