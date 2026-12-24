# Mirro backend

Java 21, Spring Boot 4 (WebFlux, reactive end to end), Gradle multi-module. The contract with the other services
is [`../contracts/CONTRACTS.md`](../contracts/CONTRACTS.md).

| Module | What it is |
|---|---|
| `common` | Shared library: roles and enums, JWT signing/verification, the R2DBC entities and repositories both apps use, `RealtimeClient` (the realtime engine's internal API), `PgEventPublisher` / `PgEventListener` (PostgreSQL `NOTIFY` / `LISTEN`). Test fixtures: an embedded PostgreSQL for integration tests. |
| `api` | The public REST API on port 8080 (`build/libs/api.jar`). Owns the database schema (Flyway, `api/src/main/resources/db/migration`). Never stores board objects: those live in the realtime engine. |
| `worker` | The AI worker (`build/libs/worker.jar`). Claims queued AI jobs, asks the configured AI provider (Claude, Ollama or a deterministic stub; see ARCHITECTURE.md, "The AI facilitator"), lays out the result and applies it through the realtime engine. Port 8081 serves only `GET /health`. |
| `devdb` | A real PostgreSQL 14 for local development, no Docker needed. |

## How a request flows

- **Auth**: HS256 JWTs signed with `JWT_SECRET` (7 days). `Authorization: Bearer <token>`; the two SSE streams also accept `?access_token=`.
- **Roles**: one SQL query per request resolves the board role (`board_members`, else `workspace_members`).
- **Board objects**: the API checks the role, then forwards to the realtime engine, which applies the change in one Yjs transaction.
- **Live events**: services `pg_notify('mirro_events', json)`; the API holds one dedicated `LISTEN` connection and fans events out to SSE clients, with a `: ping` comment every 20 s.
- **AI jobs**: the API inserts the job and `pg_notify('mirro_ai_jobs', id)` in one transaction. The worker listens and also polls every 2 s, claims with `FOR UPDATE SKIP LOCKED`, runs at most 2 jobs at once, publishes progress, and applies the result with a single `ai/apply` call (one undoable transaction). New frames and diagrams are placed in the nearest empty space.
- **AI features**: one package each in the worker (`worker/feature/<name>`: prompt, answer, layout and offline answer) and one rules class each in the API (`api/ai/feature`: input checks and what undo reverses). Providers only have a general `ask` method, so a new feature never touches them.
- **Worker restarts**: `JobRecovery` requeues this worker's unfinished jobs on shutdown and stale `running` jobs (30 s) at startup; jobs that reached the apply step (70%) are failed instead and stay undoable. The 5-minute sweep catches anything else.
- **Missed events**: when the `LISTEN` connection comes back, every SSE stream gets a `resync` event so browsers refetch.
- **Safety rules**: a board and a workspace always keep one owner (409); passwords are 8+ characters and at most 72 UTF-8 bytes; the AI rate limit holds a per-user advisory lock; internal routes match the decoded path `/internal/**`.
- **Realtime calls**: `RealtimeClient` has its own connection pool (100 connections, callers queue, idle sockets closed after 4 s so Node's keep-alive never closes one mid-request).

## Environment

All variables are listed in the contract, section 1. The ones this backend reads:

| Variable | api | worker | Default |
|---|---|---|---|
| `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD` | yes | yes | `localhost`, `5432`, `mirro`, `mirro`, `mirro` |
| `JWT_SECRET` (32+ chars) | yes | | none: startup fails |
| `INTERNAL_SECRET` | yes | yes | none: startup fails |
| `REALTIME_INTERNAL_URL` | yes | yes | `http://localhost:1235` |
| `EVAL_HOOKS_ENABLED` | yes | | `false` |
| `PUBLIC_BASE_URL` | yes | | `http://localhost:5173` |
| `AI_RATE_PER_MINUTE`, `AI_RATE_PER_DAY` | yes | | `5`, `50` |
| `AI_PROVIDER` (`claude`, `ollama` or `stub`) | yes (`/api/config`) | yes | `stub`; a provider with missing settings also falls back to the stub |
| `ANTHROPIC_API_KEY`, `CLAUDE_MODEL` | | yes | none, `claude-opus-5-5` (`AI_MODEL` still accepted) |
| `OLLAMA_API_KEY`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | | yes | none, `https://ollama.com`, none (key needed only for Ollama Cloud) |
| `SERVER_PORT` | optional | optional | `8080` / `8081` |

The `local` Spring profile (`SPRING_PROFILES_ACTIVE=local`) adds development-only defaults for the two secrets and
turns the eval hooks on. Never use it in production.

## Run locally (Windows, PowerShell)

Every command assumes a JDK 21 on the path, for example:

```powershell
$env:JAVA_HOME='<path to a JDK 21>'; $env:Path="$env:JAVA_HOME\bin;$env:Path"
cd backend
```

1. Database, in its own terminal (data stays in `<repo>/.devdb/pgdata`; `DEVDB_PORT` changes the port):
   ```powershell
   .\gradlew.bat :devdb:run
   ```
   Wait for `Dev database ready on port 5432`. Stop it with Ctrl+C, which also stops PostgreSQL. If the process
   was killed another way, a `postgres.exe` may keep the port; stop it with
   `%TEMP%\embedded-pg\PG-*\bin\pg_ctl.exe stop -D .devdb\pgdata` from the repository root.
2. API (migrates the schema on start):
   ```powershell
   $env:SPRING_PROFILES_ACTIVE='local'; .\gradlew.bat :api:bootRun
   ```
3. Worker (uses the stub AI unless `AI_PROVIDER` and that provider's settings are set):
   ```powershell
   $env:SPRING_PROFILES_ACTIVE='local'; .\gradlew.bat :worker:bootRun
   ```
4. The realtime engine (`../realtime`) must run on 1235 with the same `INTERNAL_SECRET` and `JWT_SECRET` for
   board objects, versions and AI results; everything else works without it.

Quick check: `curl -X POST http://localhost:8080/api/eval/session`.

## Test

```powershell
.\gradlew.bat build
```

Runs every test. Integration tests start an embedded PostgreSQL (no Docker) and fake the realtime engine and the
Claude API with OkHttp `MockWebServer`: no test touches the network or needs an API key.

## Docker

```bash
docker build --target api    -t mirro-api    backend
docker build --target worker -t mirro-worker backend
```

Both images run as a non-root user with a capped heap (`JAVA_TOOL_OPTIONS`); override it to tune memory.
