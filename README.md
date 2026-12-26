# KPI Dashboard — Developer Performance Tracker

A web application to track developer KPIs based on **GitHub Projects V2** data.

## Tech Stack

- **Frontend**: Next.js 15 (App Router) + TailwindCSS
- **Backend**: Next.js API Routes
- **Database**: PostgreSQL + Prisma ORM
- **Data Source**: GitHub GraphQL API (Projects V2)
- **Charts**: Recharts

---

## Getting Started

### 1. Prerequisites

- Node.js 18+
- PostgreSQL running locally (or connection string to a remote DB)
- GitHub Personal Access Token

### 2. Clone & Install

```bash
cd kpi-dashboard
npm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

Edit `.env`:

```env
# PostgreSQL connection
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/kpi_dashboard?schema=public"

# GitHub token (scopes needed: repo, read:project, read:org)
GITHUB_TOKEN="ghp_xxxxxxxxxxxxxxxxxxxx"

# Your GitHub username or org name
GITHUB_ORG_OR_USER="your-username"

# Project number (visible in GitHub Project URL)
GITHUB_PROJECT_NUMBER=1

# "user" or "organization"
GITHUB_OWNER_TYPE="user"

# For the GitHub link in the header
NEXT_PUBLIC_GITHUB_ORG_OR_USER="your-username"
```

### 4. Create GitHub Personal Access Token

1. Go to: https://github.com/settings/tokens (use Classic token)
2. Required scopes:
   - `repo` (for accessing issue data)
   - `read:project` (for accessing Projects V2)
   - `read:org` (only if `GITHUB_OWNER_TYPE=organization`)

### 5. Setup Database & Run Migrations

```bash
# Create database & apply migrations
npx prisma migrate dev --name init

# (Optional) Open Prisma Studio to inspect data
npx prisma studio
```

> **Database schema sync:** after pulling changes that add migrations, run
> `npx prisma migrate deploy` (production) or `npx prisma migrate dev`
> (local) **before** `npm run dev` — the dev script runs `prisma db pull`,
> which would otherwise rewrite `schema.prisma` from the not-yet-migrated DB.
> If the DB was originally created without migration history (tables exist
> but `_prisma_migrations` is empty), baseline it once with
> `npx prisma migrate resolve --applied <migration-name>` for each existing
> migration, then `migrate deploy`. When the DB is behind the latest
> migration, the app shows a dismissible warning modal on load (it never
> blocks the dashboard).

### 6. Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — you'll be redirected to `/dashboard`.

---

## Features & Task Guide

The full agent/developer guide (every feature, API endpoints, data model, and “I want to … → do this”)
lives in **[SKILL.md](./SKILL.md)**. Quick map:

| I want to… | How |
|---|---|
| Run the app | `"$(pwd)/repotop" --start kpi-dashboard` from the workspace root, or `npm run dev` (after `npx prisma migrate deploy`) |
| Refresh all data | **Sync GitHub** button, or `POST /api/sync/github-project` (`{"project":9}` for one board) |
| Sync only recent changes | `POST /api/sync/github-project/filtered` `{"start_date":"2026-12-01","strategy":"probe"}` |
| Export tickets to CSV | **Export CSV** button (metadata picker), or `GET /api/export?…&metadata=<Key>` — fixed columns include `Parent URL`, chosen metadata keys append at the end |
| See a ticket's parent / raw fields | `tasks.parent_*` columns / `tasks.metadata` JSONB (set at sync; see SKILL.md) |
| Map statuses to KPI buckets | Dashboard **Status mapping**, or `/api/status-mapping` |
| Check/fix DB schema sync | `GET /api/schema-status`; fix with `npx prisma migrate deploy` (the warning modal never blocks) |
| Add a board / capture a new GitHub field | `lib/projects.ts` (`PROJECTS`) / GraphQL fragments + `extractTaskMetadata` in `lib/github.ts` (auto-registers in export) |

## Usage

### Sync Data from GitHub

Click the **"Sync GitHub"** button in the top-right of the dashboard, or call the API directly:

```bash
curl -X POST http://localhost:3000/api/sync/github-project
```

The sync is **idempotent** — you can run it multiple times safely. It uses GitHub Project item IDs to upsert records.

### Filtered Sync (optional)

The full sync above stays the default. In the **Sync GitHub** popup you can set an optional
**Start date**; when it is empty the app calls the existing full-sync endpoint, and when it is
filled the app calls a separate endpoint:

```bash
curl -X POST http://localhost:3000/api/sync/github-project/filtered \
  -H 'Content-Type: application/json' \
  -d '{"project":9,"start_date":"2026-11-01","strategy":"probe"}'
```

- `start_date` is the lower bound for the item's **last update** time (not `created_at`),
  interpreted as 00:00 Asia/Jakarta. Old issues that are still active are included; newly
  created issues are included too.
- `strategy: "probe"` (default) scans every item with a few lightweight fields, then fetches
  details only for items whose `item.updatedAt` or `content.updatedAt` is on/after the date.
  This also catches label/assignee/close changes.
- `strategy: "updated"` uses the server-side `updated:` filter (cheapest, but content-only
  changes can be missed).
- A **Reset** button next to the date clears the filter (and the strategy) and returns the
  popup to the normal full-sync flow.
- `project` is optional; omit it to run the filtered sync across all configured boards.
- No schema change and no cursor: the date is explicit per request. The full-sync
  endpoint/function is untouched (the full route only rejects a stray `start_date`).

### View KPI Data

```bash
# All users
curl http://localhost:3000/api/kpi/users

# With filters
curl "http://localhost:3000/api/kpi/users?start_date=2024-01-01&end_date=2024-12-31&repository=org/repo"
```

---

## Project Structure

```
kpi-dashboard/
├── app/
│   ├── api/
│   │   ├── kpi/
│   │   │   ├── users/route.ts      # GET /api/kpi/users
│   │   │   └── summary/route.ts    # GET /api/kpi/summary
│   │   └── sync/
│   │       └── github-project/route.ts  # POST /api/sync/github-project
│   ├── dashboard/
│   │   └── page.tsx               # Main dashboard UI
│   ├── globals.css
│   └── layout.tsx
├── components/
│   ├── FilterBar.tsx              # Date range + repo filter
│   ├── KPITable.tsx               # Sortable KPI table
│   ├── SummaryCards.tsx           # Summary stat cards
│   ├── SyncButton.tsx             # Sync trigger button
│   └── UserChart.tsx              # Bar chart (Recharts)
├── lib/
│   ├── github.ts                  # GitHub GraphQL client
│   ├── kpi-service.ts             # KPI calculation logic
│   ├── prisma.ts                  # Prisma singleton
│   ├── repository.ts              # DB access layer
│   └── sync-service.ts            # Sync orchestration
├── prisma/
│   └── schema.prisma              # Database schema
└── .env.example
```

---

## Parent tickets, metadata & dynamic export

- **Parent ticket:** when a ticket is a GitHub sub-issue, its parent
  (`Issue.parent`: number, title, URL, repository) is stored in dedicated
  `tasks.parent_*` columns, shown on the ticket card, and exported as the
  fixed `Parent URL` CSV column.
- **Metadata:** every sync also saves a flat snapshot of all other field
  values and issue attributes (labels, all assignees, author, milestone,
  state, plus every ProjectV2 custom field) into `tasks.metadata` (JSONB).
- **Master key registry:** each sync upserts every newly discovered
  metadata key into `task_metadata_keys` (`GET /api/export/metadata-keys`).
- **Dynamic export columns:** the Export button opens a picker listing
  those registered keys; chosen keys are appended as CSV columns after all
  fixed columns (e.g. `GET /api/export?metadata=Priority&metadata=Author`).
  With no `metadata` param the export is exactly the fixed columns.

## KPI Metrics Explained

| Metric | Description |
|--------|-------------|
| **Total Tasks** | All issues/PRs assigned to the user |
| **Completed Tasks** | Tasks with status `DONE` |
| **Completion Rate** | `completed / (total - cancelled) × 100%` |
| **Avg Cycle Time** | Average days from `createdAt` to `closedAt` for completed tasks |
| **Active Tasks** | Tasks in `TODO` or `IN_PROGRESS` status |

---

## Status Mapping

The app maps GitHub Project V2 status field values to internal statuses:

| GitHub Status | Internal |
|---------------|----------|
| Todo / Backlog | `TODO` |
| In Progress / WIP / Doing | `IN_PROGRESS` |
| Done / Complete / Closed | `DONE` |
| Cancelled | `CANCELLED` |

If a GitHub issue is `CLOSED` state, it's automatically marked as `DONE`.

---

## Troubleshooting

**"Project not found" error**
- Make sure `GITHUB_PROJECT_NUMBER` matches the URL: `github.com/users/USERNAME/projects/NUMBER`
- Ensure the token has `read:project` scope

**Database connection error**
- Check `DATABASE_URL` in `.env`
- Ensure PostgreSQL is running: `pg_isready`

**No data showing**
- Click "Sync GitHub" button first
- Check the browser console and server logs for errors
