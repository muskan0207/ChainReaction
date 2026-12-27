# ChainReaction — Visual Dependency Intelligence & Cascading Failure Simulation Platform

> **Understand the consequences before they happen.**

ChainReaction is a full-stack visual dependency modeling, cascading failure simulation, Monte Carlo risk analysis, and real-time collaboration platform built for software architectures, cloud infrastructure networks, business operations, and supply chains.

---

## Product Overview

Modern interconnected systems rarely fail in isolation. A single regional database outage, secrets vault expiration, or Tier-1 supplier disruption propagates across hidden synchronous and operational dependencies. ChainReaction enables architects, SREs, and operations leaders to:

- Visually map directed dependency topologies (`A -> B` means **B depends on A**, and failures propagate from **A** to **B**)
- Detect single points of failure (SPOFs), cycles, strongly connected components, and high-fan-in hubs deterministically
- Run event-driven cascading failure simulations with live playback, recovery timelines, and blast-radius metrics
- Execute reproducible Monte Carlo risk studies (local Web Worker or distributed BullMQ + Redis jobs)
- Compare isolated What-If architectural mitigations side-by-side before shipping changes
- Collaborate in real time across role-scoped multi-tenant workspaces (`OWNER`, `EDITOR`, `VIEWER`)
- Export print-ready executive briefings, PDF reports, and spreadsheet-safe CSV tables

---

## Screenshots

To populate repository screenshots after launching locally (`http://localhost:3000`):

1. Create a `docs/screenshots/` directory at the repository root.
2. Capture 1440×900 dark-mode PNG screenshots of:
   - `docs/screenshots/workspace-editor.png` — Graph Workspace with Component Library, Properties Inspector, and Live Simulation Playback
   - `docs/screenshots/simulation-studio.png` — Simulation Studio showing Monte Carlo histogram and What-If side-by-side delta comparison
   - `docs/screenshots/analytics-dashboard.png` — Simulation Analytics with Failure Progression, Risk Heatmap, and Recovery Timeline
   - `docs/screenshots/team-access.png` — Team, RBAC, Sessions, and Backend Persistence Adapter view
3. Reference them here using standard Markdown image syntax (`![Workspace](docs/screenshots/workspace-editor.png)`).

---

## Core Capabilities

| Domain | Highlights |
| --- | --- |
| **Visual Dependency Editor** | React Flow canvas with 13 custom node categories, directed edges, grouping/ungrouping, Dagre auto-layout, undo/redo, copy/paste, snap-to-grid, mini-map, PNG/SVG/JSON v2 export, and named snapshots |
| **Graph Intelligence Engine** | Pure TypeScript BFS/DFS, upstream/downstream tracing, cycle & Tarjan SCC detection, in/out-degree centrality, disconnected subgraph warnings, and SPOF identification |
| **Cascading Failure Simulation** | Event-driven propagation model with deterministic & seeded probabilistic execution, required vs optional dependencies, redundancy path mitigation, MTTR recovery curves, and cyclic-loop protection |
| **Monte Carlo & What-If** | Reproducible seeded probabilistic runs (`10–500` iterations) via Web Worker (local) or BullMQ/Redis worker (backend), plus isolated What-If architecture delta comparison |
| **Multi-User Collaboration** | Socket.IO `/collaboration` gateway with JWT handshake auth, online member presence, throttled remote cursors, versioned optimistic concurrency (`409 Conflict` resolution), and automatic reconnect sync |
| **Optional Gemini AI Assistant** | Strictly server-side `@google/genai` (`gemini-4-hydrogen`) for NL-to-graph proposals (mandatory Review & Approval), topology audits, and grounded simulation explanations; platform works 100% without AI |
| **Reports & Exports** | `@media print` briefing layout, `jsPDF` export, and RFC 4180 spreadsheet-safe CSV export neutralizing formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) |

---

## System Architecture

```text
+-------------------------------------------------------------------------+
|                        React + TypeScript SPA                           |
|  React Flow Canvas | Simulation Studio | Analytics | Team & Access UI   |
|  Zustand Stores | LocalStorage Adapter  <--->  HTTP / Socket.IO Adapter |
+--------------------------+------------------------------+---------------+
                           | REST (Bearer + HttpOnly)     | WebSockets
                           v                              v
+-------------------------------------------------------------------------+
|                    NestJS Modular Backend (:4000)                       |
|  Auth (scrypt + JWT rotation) | Workspaces & RBAC | Projects | Graphs   |
|  Scenarios | Snapshots | Simulations | Reports | AI | Socket.IO Gateway |
|  Swagger/OpenAPI (/api/docs) | Helmet | ValidationPipe | Rate Limiting  |
+--------------------------+------------------------------+---------------+
                           | Prisma ORM                   | BullMQ
                           v                              v
             +---------------------------+   +---------------------------+
             |     PostgreSQL 16         |   |         Redis 7           |
             |  13 Relational Tables     |   |  Async Simulation Queue   |
             |  Constraints & Cascades   |   |  Progress & Cancellation  |
             +---------------------------+   +---------------------------+
```

> **Preview Runtime Transparency:** In browser-only preview environments (such as AI Studio without Docker/PostgreSQL), the frontend automatically operates via the `LocalStorage` repository adapter and the lightweight preview server (`server.ts`, port `3000`) for Gemini AI proxying. When `VITE_API_BASE_URL` points to the NestJS backend (`http://localhost:4000/api/v1`), the UI switches seamlessly to PostgreSQL + Prisma + Socket.IO + BullMQ persistence without pretending an unavailable database is connected.

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router, `@xyflow/react`, `@dagrejs/dagre`, Zustand, Recharts, Framer Motion, Lucide React, `jsPDF`, `socket.io-client`
- **Backend (`/backend`):** NestJS 11, TypeScript, PostgreSQL 16, Prisma ORM 6, Socket.IO 4, BullMQ 5 + Redis 7, Swagger/OpenAPI, Helmet, `@nestjs/throttler`, `@google/genai`
- **Testing & Quality:** Vitest, Testing Library (`jsdom`), Playwright E2E, TypeScript strict checking, ESLint, Prettier, GitHub Actions CI

---

## Database Architecture (PostgreSQL + Prisma)

Defined in `backend/prisma/schema.prisma` with an initial SQL migration in `backend/prisma/migrations/20261206000000_init/migration.sql`:

- **`users` & `sessions`**: Email unique index, salted `scrypt` password hashes, hashed opaque refresh tokens, `token_family` reuse detection, and session revocation timestamps.
- **`workspaces`, `workspace_members`, `workspace_invitations`**: Multi-tenant isolation with `OWNER`, `EDITOR`, and `VIEWER` roles (`@@unique([workspaceId, userId])`) and hashed one-time invitation tokens.
- **`projects`, `nodes`, `edges`**: Optimistic concurrency `version` column on `projects`, normalized graph tables with `@@unique([projectId, clientKey])`, `@@unique([projectId, sourceNodeId, targetNodeId])`, self-loop check constraint, and `ON DELETE CASCADE`.
- **`scenarios`, `simulation_runs`, `simulation_events`, `project_snapshots`, `activity_logs`**: Full historical traceability for deterministic runs, BullMQ Monte Carlo jobs, event streams, named snapshots, and workspace audit logs.

---

## Local Installation & Running

### Option A: Full Stack with Docker Compose (Recommended)

```bash
# 1. Configure environment variables (optional Gemini key)
cp .env.example .env
cp backend/.env.example backend/.env

# 2. Build and start PostgreSQL 16, Redis 7, NestJS API (:4000), and Frontend (:3000)
docker compose up --build

# 3. Optional: seed an initial workspace & starter topology (set SEED_ADMIN_PASSWORD >= 10 chars)
docker compose exec -e SEED_ADMIN_PASSWORD="StrongLocalPass!2026" backend npm run prisma:seed
```

- Frontend: `http://localhost:3000`
- NestJS API: `http://localhost:4000/api/v1`
- Swagger / OpenAPI Docs: `http://localhost:4000/api/docs`
- Health & Readiness Probes: `http://localhost:4000/api/v1/health` and `/api/v1/health/ready`

### Option B: Local Node.js Development (Without Frontend Container)

```bash
# 1. Start PostgreSQL & Redis
docker compose up -d postgres redis

# 2. Setup and start NestJS backend
cd backend
cp .env.example .env
npm ci
npx prisma generate
npx prisma migrate dev
SEED_ADMIN_PASSWORD="StrongLocalPass!2026" npm run prisma:seed
npm run start:dev

# 3. In a second terminal at repo root, start the React frontend connected to NestJS
cd ..
npm ci
VITE_API_BASE_URL=http://localhost:4000/api/v1 npm run dev
```

---

## API Documentation

Interactive Swagger/OpenAPI 3.0 documentation is automatically served by the NestJS backend at `/api/docs` (JSON spec at `/api/docs-json`). Key route groups:

- `POST /api/v1/auth/register`, `login`, `refresh`, `logout`, `logout-all`
- `GET/PATCH /api/v1/users/me`, `GET/DELETE /api/v1/users/me/sessions`
- `GET/POST /api/v1/workspaces`, `members`, `invitations`, `invitations/accept`, `activity`
- `GET/POST /api/v1/workspaces/:workspaceId/projects`, `GET/PATCH/DELETE /api/v1/projects/:projectId`
- `GET/PUT /api/v1/projects/:projectId/graph` (optimistic concurrency via `expectedVersion`)
- `GET/POST/DELETE /api/v1/projects/:projectId/scenarios`
- `GET/POST /api/v1/projects/:projectId/snapshots`, `POST .../:snapshotId/restore`
- `POST /api/v1/projects/:projectId/simulations/run` (synchronous authoritative)
- `POST/GET/DELETE /api/v1/projects/:projectId/simulations/jobs` (BullMQ background jobs)
- `GET /api/v1/projects/:projectId/reports/:runId?format=json|csv`
- `GET/POST /api/v1/ai/*` (`status`, `generate-graph`, `analyze-simulation`, `suggest-improvements`)
- Socket.IO namespace: `/collaboration` (`project:join`, `cursor:move`, `graph:update`, `sync:request`)

---

## Simulation Model Assumptions

1. **Directionality:** Every edge `A -> B` means **B depends on A**; failure propagation travels downstream from `A` to `B`.
2. **User-Defined Estimates:** Component failure probabilities, propagation likelihoods, propagation delays, MTTR recovery times, and hourly operational costs are user-configured planning estimates, not measured production telemetry.
3. **Single Authoritative Engine & Deterministic vs Seeded Probabilistic Modes:** Both frontend (`src/engine/simulationEngine.ts`) and backend (`backend/src/engine/simulation.engine.ts`) execute the exact same pure-TypeScript simulation core (`simulationCore.ts`, kept synced via `npm run sync:engine` and verified by automated parity tests). Deterministic runs use strength-adjusted thresholds (`>= 38%` for required strength >= 4, `>= 50%` for required strength <= 3, `>= 55%` for optional edges). Probabilistic and Monte Carlo runs use a seeded Mulberry32 PRNG (`roll < effective probability`) so every seed is 100% reproducible.
4. **Redundancy Mitigation:** When redundancy protection is enabled and a dependent component has another healthy upstream dependency of the same dependency category, optional or medium-strength (`<= 3`) faults are absorbed while critical required faults (`>= 4`) are downgraded to `degraded` instead of `failed`.
5. **Safety Bounds:** Cyclic graphs are protected with per-node transition caps (`6`), hard ceilings (max `2,500` events, max `1,440` simulated minutes, max `500` Monte Carlo iterations).
6. **Resilience Score (0–100):** Weighted heuristic combining blast-radius containment (`40%`), critical component protection (`25%`), recovery speed (`20%`), and structural health from SPOF and cycle analysis (`15%`).

---

## Testing Instructions

```bash
# Frontend unit, graph algorithm, simulation engine & component tests
npm test

# Frontend TypeScript check & production Vite build
npm run lint
npm run build

# Backend auth, security, RBAC, isolation, concurrency & simulation tests
cd backend && npm ci && npx prisma generate && npm test && npm run typecheck && npm run build

# Optional Prisma schema check without a live database (safe non-production URL)
cd backend && DATABASE_URL="postgresql://ci_validate:ci_validate@127.0.0.1:5432/chainreaction_ci?schema=public" npx prisma validate

# Playwright End-to-End tests (install Chromium once locally)
npx playwright install chromium
npm run test:e2e
```

---

## Deployment Guide

1. Provision managed PostgreSQL 16 (with SSL) and managed Redis 7.
2. Set strong 32+ character `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values, explicit `CORS_ORIGINS`, `COOKIE_SECURE=true`, `DATABASE_URL`, and optional `GEMINI_API_KEY`.
3. Build and deploy `backend/Dockerfile` (installs dependencies via `npm ci` using `backend/package-lock.json`, compiles `src/` into `dist/main.js`, and runs `npx prisma migrate deploy && node dist/main.js` on startup). For non-Docker deployments, run `npm ci && npx prisma generate && npm run build && npx prisma migrate deploy && npm run start:prod` inside `backend/`.
4. Build `Dockerfile` (installs dependencies via `npm ci` using root `package-lock.json`) with `--build-arg VITE_API_BASE_URL=https://api.yourdomain.com/api/v1` and serve via Nginx or a CDN. For standalone local preview mode without Docker, run `npm ci && npm run build && NODE_ENV=production npm start` (serves `dist/` and `/api/*` via `server.ts` on port `3000`).
5. Configure orchestrator health checks against `/api/v1/health` (liveness) and `/api/v1/health/ready` (PostgreSQL + Redis readiness).

---

## Known Limitations

- **Preview Environment Persistence:** Browser-only preview environments without Docker/PostgreSQL use the `LocalStorage` adapter; multi-user collaboration, server-side RBAC, and BullMQ background jobs require launching the NestJS + PostgreSQL + Redis backend via Docker Compose.
- **Conflict Granularity:** Real-time collaboration uses versioned graph snapshots with optimistic concurrency control (`409 Conflict` + one-click reload) rather than fine-grained CRDT merging.
- **Email Delivery for Invitations:** Workspace invitations generate cryptographically hashed one-time tokens returned to the workspace owner for sharing; connecting an SMTP/transactional email provider (e.g., Postmark/SES) is left to deployment configuration.
- **Simulation Fidelity:** Propagation outputs reflect user-authored dependency graphs and cost/MTTR estimates rather than live APM/telemetry ingestion.
