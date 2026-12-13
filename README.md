# Fleet Management: Construction Equipment Platform

A web platform for construction companies that centralizes **equipment, site reservations,
maintenance and cost tracking**, so equipment is never double-booked and broken machines
never get sent to a site.

**Stack:** FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL · Angular 20 · Angular Material · Playwright

## Screenshots
| Dashboard | Live fleet map |
|---|---|
| ![Dashboard with the top-priority machine, fleet KPIs, a live map and fleet status](docs/images/dashboard.png) | ![Every machine's last GPS position on one map, with location, type and status filters](docs/images/fleet-map.png) |
| **Site map: machines on site now** | **Reservation conflict with alternatives** |
| ![A site's work area with the machines inside it, updated every few seconds](docs/images/site-map.png) | ![A conflicting request names the overlapping booking and recommends free excavators](docs/images/reservation-conflict.png) |
| **Operator's Today board** | **Safety check that blocks a machine** |
| ![Every machine with its check status and hours for today](docs/images/today-board.png) | ![Failed brakes: the operator is told not to operate the machine and submitting blocks it](docs/images/safety-check.png) |
| **Maintenance board** | **Site costs vs. budget** |
| ![Planned, in-progress and done work with parts, labour and cost on each card](docs/images/maintenance-board.png) | ![Operating and maintenance costs per site, with an over-budget site flagged](docs/images/site-costs.png) |

How to use the app as each role: [docs/USER_GUIDE.md](docs/USER_GUIDE.md).

## Demo accounts

The seed creates one local demo account per role; their emails and password are in
[SETUP.md](SETUP.md#demo-sign-in). In a development build (`npm start`), the sign-in page also has
**Demo accounts** buttons that sign in as each role with one click.

## Quick start
```bash
docker compose up -d db
cd backend && python -m venv .venv && .venv/Scripts/pip install -r requirements-dev.txt   # Windows
alembic upgrade head && python seed.py && uvicorn app.main:app --reload
cd ../frontend && npm ci && npm start          # http://localhost:4200
```
See the docs below for the full setup.

## Docs
| Doc | What's inside |
|---|---|
| [docs/SCOPE.md](docs/SCOPE.md) | Refined MVP scope for the demo and what is deferred |
| [SETUP.md](SETUP.md) | Installing tools and dependencies |
| [RUNNING.md](RUNNING.md) | Running the app, tests and linters |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Git workflow, PR rules, definition of done |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Repository and module layout |
| [docs/API_CONVENTIONS.md](docs/API_CONVENTIONS.md) | REST conventions shared by BE and FE |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | How to use the app, one section per role |
| [docs/TEST_PLAN.md](docs/TEST_PLAN.md) | Demo scenarios and acceptance checks |
| [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) | Storyline for the 5-minute demo video |
| [docs/STYLE_GUIDE.md](docs/STYLE_GUIDE.md) | UI design system: colours, typography, layout, components |
| [AGENTS.md](AGENTS.md) | Rules for AI coding agents (also read by humans!) |

Original brief (Romanian): [PROJECT_DETAILS.md](PROJECT_DETAILS.md)

## Task tracking
[Sprint 2 board](https://github.com/users/Andrei-Borta/projects/2) · GitHub Issues + the **Demo 2 – Dec 13** milestone. Pick an unassigned issue in your lane
(`backend` / `frontend` / `qa` / `docs`), **assign it to yourself**, and follow [CONTRIBUTING.md](CONTRIBUTING.md).
