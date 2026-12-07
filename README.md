# Gymkhana Central - new management software

NestJS API (`backend/`) + Next.js app (`frontend/`) on the club's EXISTING SQL Server databases
(gymkhana, Hotel, GeneralStore). No table is dropped or rewritten.

## Run it locally
| What | Command (from the folder) | URL |
|---|---|---|
| Database changes | `cd backend && node scripts/migrate.mjs` (`--status` to look first) | - |
| API | `cd backend && powershell -File scripts/restart-dev.ps1` | http://localhost:5200 (`/api/health`) |
| Web app | `cd frontend && npm run build && npm start` | http://localhost:3100 |
| API tests (260) | `cd backend && npx vitest run --config ./vitest.config.e2e.ts` | needs old API on :5153 for parity |
| Browser tests (69) | `cd frontend && npx playwright test` | needs both servers up |

Local settings are in `backend/.env` (never committed; see `.env.example`).

## Updating the live server (without moving the database)
1. Back up the server database.
2. Copy `database/migrations/` and `backend/scripts/migrate.mjs` to a machine that can reach it; set `DB_AUTH=sql`, `DB_SERVER`, `DB_USER`, `DB_PASSWORD` and run `node scripts/migrate.mjs --status`, then without the flag.
3. Each file runs once, in one transaction; originals of any changed stored procedure are saved in `dbo.schema_migration_backups`. Manual rollback scripts are in `database/rollback/`.

## Folders
- `docs/reference/` - old API contract (swagger), decompiled old code, and every stored procedure / view (reference only, not committed).
- `docs/DAY-1-2-REPORT.md`, `docs/DAY-3-REPORT.md`, `docs/DAY-4-REPORT.md`, `docs/DAY-5-REPORT.md`, `docs/DAY-6-REPORT.md` - what was built, what changed vs the old system, what needs a decision.
