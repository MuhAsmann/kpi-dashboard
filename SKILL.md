---
name: kpi-dashboard
description: >-
  Developer KPI dashboard fed by GitHub Projects V2 sync. Use when the user wants to run/debug
  this app, sync GitHub boards (full or date-filtered), check KPI/summary/daily-timeline data,
  export tickets to CSV (including parent-ticket and dynamic metadata columns), map statuses to
  KPI buckets, check database schema/migration sync, or add boards/fields/columns.
---

# KPI Dashboard — Features & Task Guide

Next.js + Prisma/PostgreSQL app that syncs GitHub ProjectV2 boards into Postgres and serves
KPI dashboards, calendar/daily-timeline views, and CSV exports. Boards are configured in
`lib/projects.ts` (`PROJECTS`: number + label); data flow is
GitHub GraphQL (`lib/github.ts`) → sync (`lib/sync-service.ts`) → Postgres (`prisma/schema.prisma`)
→ KPI APIs (`lib/kpi-service.ts`) / export (`app/api/export`).

## Running It

```bash
# Preferred (from workspace root): managed by the repotop TUI
"$(pwd)/repotop" --start kpi-dashboard        # dev mode: npm run dev on :3000
"$(pwd)/repotop" --status                     # running? ports/pids/branch
"$(pwd)/repotop" --logs kpi-dashboard --tail 50

# Direct: apply migrations FIRST (see “Gotchas”), then:
npm run dev     # prisma db pull && prisma generate && next dev
```

Env (`.env`, see `.env.example`): `DATABASE_URL`, `GITHUB_TOKEN` (scopes: `repo`,
`read:project`, `read:org`), `GITHUB_ORG_OR_USER`, `GITHUB_OWNER_TYPE` (`user`|`organization`),
`NEXT_PUBLIC_GITHUB_ORG_OR_USER`. Local Postgres: `docker compose up -d db` (:5432).
After `prisma generate`, restart a long-running dev server (stale Prisma client in memory).

## “I Want To …” → Do This

| Want | Do |
|---|---|
| Start/stop/restart the app | Repotop (above) or `npm run dev` after `npx prisma migrate deploy`. Never start a second instance on :3000. |
| Refresh **all** board data | Dashboard **Sync GitHub** button, or `POST /api/sync/github-project` with `{}` (all boards) or `{"project":9}`. Body may also set `skipStatuses: ["Done", …]` to skip unchanged items. |
| Sync only recent changes (e.g. Dec 1 → now) | `POST /api/sync/github-project/filtered` `{"start_date":"2026-12-01","strategy":"probe"}` — `start_date` = last-update ≥ that date 00:00 Asia/Jakarta; `project` optional. `strategy:"updated"` is cheaper but can miss content-only changes. (Full-sync endpoint rejects `start_date`.) |
| Watch/cancel a running sync | `GET /api/sync/github-project` → `{logs, running}` (progress in `sync_logs`); `POST /api/sync/github-project/cancel` (no body needed; cooperative, repeated call force-cancels a dead worker after 30s). Only one sync at a time — a second gets `409 already_running`. |
| Per-developer KPI + tickets | `/dashboard` UI, or `GET /api/kpi/users?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&repository=org/repo&project=9` (`repository` repeatable; dates filter `created_at`). |
| Totals + repository list | `GET /api/kpi/summary` (same params) → `{summary, repositories}`; also powers the dashboard header cards. |
| Who worked on what, hour by hour (WIB 9–17) | `/daily-timeline` UI, or `GET /api/kpi/daily-timeline?date=YYYY-MM-DD&project=9&repository=…&user_id=…`. |
| Calendar view of tasks | `/calendar` page (client-side over KPI user data). |
| Export tickets to CSV | **Export CSV** button (opens metadata picker), or `GET /api/export?start_date=…&end_date=…&repository=…&project=9&metadata=Priority&metadata=Author`. Fixed columns always include `Parent URL`; chosen `metadata` keys are appended after all fixed columns. |
| Know which metadata fields can be exported | `GET /api/export/metadata-keys`, or table `task_metadata_keys`. Populated automatically by every sync — no manual registration. |
| Find a ticket's **parent** ticket | Sub-issues only: `tasks.parent_url` (plus `parent_title/number/repository`), shown as a chip on dashboard ticket cards, exported as `Parent URL`. Captured from GitHub `Issue.parent` at sync — re-sync the ticket to populate. |
| See every raw field value of a ticket | `tasks.metadata` (JSONB): all ProjectV2 field values by field name + Labels/Assignees/Author/Milestone/State. Parse in SQL with `metadata->>'Priority'`. |
| Map board statuses → KPI buckets (Done etc.) | Dashboard **Status mapping** (dashboard shows a warning while tasks are unmapped), or API: `GET/POST /api/status-mapping`, `POST/DELETE /api/status-mapping/buckets`. Each project needs exactly one `is_done` bucket; completion rate depends on it. |
| Check DB schema vs latest migration / dismiss the warning | `GET /api/schema-status` → `{synced, pendingMigrations, …}`. The “Database schema is out of sync” modal is **warning-only** (dismiss = hidden for the session, app never blocked). Fix for real: `npx prisma migrate deploy` (prod) or `npx prisma migrate dev` (local). |
| Add a GitHub Project board | Add `{number, label}` to `PROJECTS` in `lib/projects.ts` — sync targets, header project filter, export and sync scoping all read from it. |
| Capture a **new GitHub field** into metadata/export | Add its GraphQL fragment in **both** query copies in `lib/github.ts` (`PROJECT_ITEM_DETAIL_FIELDS` + inline in `fetchGitHubProjectItems`) and a case in `extractTaskMetadata()` (`lib/github.ts`). Next sync auto-registers the key in `task_metadata_keys` → appears in the export picker. **No migration needed** (JSONB). |
| Add a real DB column | Edit `prisma/schema.prisma`, `npx prisma migrate dev --name <change>` (commit the migration folder), extend `upsertTask` (`lib/repository.ts`) **and both sync persist paths** in `lib/sync-service.ts` (full + filtered). |
| Debug a failed/hung sync | `"$(pwd)/repotop" --logs kpi-dashboard`; `GET /api/sync/github-project` logs; `sync_logs.message`. `409` = another sync running; `RUNNING` >30min is auto-failed as stale on next sync. |
| Debug GitHub errors | Check `GITHUB_TOKEN` scopes above and that the project number/owner in `lib/projects.ts` + env match the board URL. |

## API Reference

| Endpoint | Purpose |
|---|---|
| `POST /api/sync/github-project` `{project?, skipStatuses?}` | Full sync (`409` if one is running) |
| `GET /api/sync/github-project` | Recent sync logs + currently running sync |
| `POST /api/sync/github-project/cancel` | Cancel running sync (repeat to force after 30s) |
| `POST /api/sync/github-project/filtered` `{start_date, strategy?, project?}` | Date-filtered sync (`probe` default) |
| `GET /api/kpi/users?start_date&end_date&repository&project` | Per-user KPIs + tickets (incl. parent + metadata) |
| `GET /api/kpi/summary?…` | Totals, unmapped/overdue counts, last sync, repositories |
| `GET /api/kpi/daily-timeline?date&project&repository&user_id` | Hourly work entries for a day (WIB) |
| `GET /api/export?…&metadata=<Key>` (repeatable) | CSV export; fixed cols + optional trailing metadata cols |
| `GET /api/export/metadata-keys` | Registered metadata keys for the export picker |
| `GET /api/status-mapping?project=` / `POST /api/status-mapping` `{entries}` | Raw status → bucket mapping |
| `POST/DELETE /api/status-mapping/buckets` | Create/remove KPI buckets per project |
| `GET /api/schema-status` | `{synced, pendingMigrations, failedMigrations, …}` (warning modal source) |

Pages: `/dashboard` (main KPIs/charts/table, filters persisted in URL + localStorage),
`/calendar`, `/daily-timeline`.

## Data Model (`prisma/schema.prisma`)

- `users` — GitHub assignees (unique `github_login`); a task's assignee is the first assignee.
- `tasks` — one row per (issue, board): unique `(github_issue_id, project_number)`, so the same
  issue on two boards is two rows. Holds typed columns (`status` free text, dates, story points)
  plus `parent_*` columns and `metadata` JSONB snapshot.
- `task_labels`, `task_histories` — labels and status-change timeline per task (KPI cycle time,
  CSV Timeline/Time-in-Status columns are computed from histories + bucket mapping).
- `project_buckets` / `status_mappings` — per-project KPI bucket taxonomy (one `is_done` bucket).
- `sync_logs` — every sync run: progress (`total/processed_items`, `current_stage`),
  `cancel_requested`, terminal `SUCCESS|FAILED|CANCELLED`.
- `task_metadata_keys` — master registry of metadata keys seen by syncs (`source`, `value_type`,
  `seen_count`, first/last seen) powering dynamic export columns.

## Gotchas

- **`npm run dev` runs `prisma db pull` first** — it rewrites `schema.prisma` from the live DB.
  Always `prisma migrate deploy` *before* `npm run dev` after pulling migration changes, or the
  pull silently reverts your schema locally (recover with `git checkout -- prisma/schema.prisma`).
- DBs created without migration history (tables exist, `_prisma_migrations` empty) show every
  migration as pending: baseline once with `npx prisma migrate resolve --applied <name>` per
  existing migration, then `migrate deploy`.
- Status is per-board free text — a status with no bucket mapping counts as unmapped (not done).
- KPI/export date filters compare `tasks.created_at`; the filtered-sync `start_date` compares
  last-update instead (old but still-active tickets included).
- All “today” boundaries (filtered sync, daily timeline) are Asia/Jakarta (UTC+7).

## Key Files

- `lib/github.ts` — GraphQL queries + `extractParentTicket` / `extractTaskMetadata`
- `lib/sync-service.ts` — full sync, filtered sync, single-run guard, progress/cancel
- `lib/repository.ts` — Prisma writes incl. `upsertTask`, `upsertMetadataKeys`
- `lib/kpi-service.ts` — KPI aggregation, summary, repositories/statuses
- `lib/status-mapping.ts` / `lib/kpi-buckets.ts` — bucket lookup used by KPIs + export
- `lib/schema-status.ts` — migration drift check behind the warning modal
- `lib/projects.ts` — configured boards (`PROJECTS`)
- `components/ExportButton.tsx` — CSV export + metadata picker modal
- `components/SchemaSyncWarningModal.tsx` — session-dismissible schema warning
