# Mirro realtime engine

Node 22 + TypeScript service that holds every open board as a Yjs CRDT document and syncs it between
browsers over WebSockets (Hocuspocus). The Java services change boards through its internal HTTP API, so
REST and AI edits reach every open browser live. The binding interface is `contracts/CONTRACTS.md`
(sections 1, 2, 4, 7 and 9).

## What it does

- **WebSocket sync** on `REALTIME_PORT` (any URL path, so `/ws` behind Caddy works). One Yjs document per
  board; the Hocuspocus document name is the board id (lower-case UUID only).
- **Auth and roles**: the provider `token` is an HS256 JWT. The engine verifies it, asks the API for the
  user's role (`GET /internal/boards/{boardId}/members/{userId}/role`, cached 10 s) and rejects users
  without access. Commenters and viewers get a read-only connection: the server drops any document change
  they send, while they still receive updates and presence. If the API cannot be reached, the role check is
  retried 3 times and the client is told `unavailable` (it retries) rather than `no-access`.
- **Live re-check**: every 15 s each open connection's token expiry and role are checked again (uncached);
  an expired token, removed access or a role crossing the edit line closes the socket (code 4205), and the
  browser reconnects with its current role.
- **Presence** is pinned to the token: the engine overwrites `user.id`/`user.name`, drops presence states
  over 16 KB, and limits WebSocket messages to 32 MiB.
- **Storage** in PostgreSQL (`board_updates`, `board_snapshots`, created by the API's Flyway migrations).
  Updates are merged and written as one row about once a second; a board loads as its newest snapshot plus
  the later rows; compaction writes a snapshot after 500 rows or 10 minutes and keeps the newest 30 `auto`
  snapshots plus every `manual`/`restore` one. A board is never unloaded with unsaved changes; failed saves
  are retried every 5 s. A deleted board (its row is gone) drops its unsaved changes, closes its sockets with
  `board-deleted` and unloads.
- **Internal HTTP API** on `REALTIME_INTERNAL_PORT` (never public, `X-Internal-Secret` required): objects
  CRUD, AI apply/undo, versions, restore, compaction, board delete. Every write is one Yjs transaction and is saved to the
  database before the reply. Values are range-checked (finite numbers, coordinates within ±1e7, text up to
  20,000 characters).
- **AI undo**: each AI job is one transaction with origin `ai:<jobId>`, tracked by its own `Y.UndoManager`
  while the board stays in memory; after a restart the stored `undoData` is replayed instead, reverting only
  fields nobody changed since. Repeating an undo is a no-op; with neither an undo manager nor `undoData` the
  engine answers 409 `undo_unavailable`.
- **Version restore** writes the difference between the old snapshot and the live board as one ordinary
  transaction (`restore:<userId>`), so it syncs to everyone and is undoable. A `restore` snapshot of the
  state before the restore is saved first.
- **Two copies** can run side by side, linked through Redis (`REDIS_URL`). Each copy stores only the
  changes made on it; changes that arrive through Redis are not stored twice. A copy that received Redis
  changes writes a snapshot when it unloads the board, so they are stored even if the other copy crashed.

## Source layout

| File | Purpose |
|---|---|
| `src/index.ts` | Entry point: config, database, start, graceful shutdown |
| `src/server.ts` | Hocuspocus server, Redis extension, internal API wiring |
| `src/config.ts` | Environment variables |
| `src/auth.ts` | JWT check, role checker (with retries), `onAuthenticate` logic |
| `src/revalidation.ts` | Re-checks open connections every 15 s and closes those whose access changed |
| `src/presence.ts` | Pins presence identity to the token and caps presence size |
| `src/schema.ts` | Object types, defaults, validation, JSON <-> Y.Map |
| `src/board-ops.ts` | List/create/patch/delete objects on a Y.Doc |
| `src/ai-undo.ts` | Apply AI operations, undo with the undo manager or undoData |
| `src/versions.ts` | Manual versions and restore-as-diff |
| `src/persistence.ts` | Loading, batched saving and compaction (Hocuspocus extension) |
| `src/store.ts`, `src/pg-store.ts`, `src/memory-store.ts` | Storage interface, PostgreSQL and in-memory implementations |
| `src/document-leases.ts` | Keeps boards loaded 30 s after an internal API call |
| `src/internal-api.ts` | Internal HTTP routes |

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `JWT_SECRET` | required, 32+ chars | HS256 key shared with the API (its UTF-8 bytes) |
| `INTERNAL_SECRET` | required | Value of `X-Internal-Secret` for internal calls in both directions |
| `DATABASE_HOST` / `DATABASE_PORT` / `DATABASE_NAME` / `DATABASE_USER` / `DATABASE_PASSWORD` | `localhost` / `5432` / `mirro` / `mirro` / empty | PostgreSQL |
| `API_INTERNAL_URL` | `http://localhost:8080` | Java API, for the role check |
| `REALTIME_PORT` / `REALTIME_INTERNAL_PORT` | `1234` / `1235` | Listen ports |
| `REDIS_URL` | unset | Optional, e.g. `redis://localhost:6379`, links several copies |

On start the engine waits up to 60 s for PostgreSQL and for the two tables (the API creates them).

## Run

```bash
npm install
npm run dev        # tsx watch, reads the environment above
npm run build      # compile to dist/
npm start          # node dist/index.js
```

Docker: `docker build -t mirro-realtime .` (multi-stage, runs as the non-root `node` user, exposes 1234 and 1235).

## Test

```bash
npm test           # vitest; no database or Redis needed (in-memory store)
npm run typecheck
```

The tests cover object validation and defaults, concurrent text merging, AI apply/undo (both paths),
restore, batching and compaction, every internal route, and end-to-end WebSocket clients (live REST
writes, read-only viewers, two editors converging, saving on shutdown). They also cover demoted, removed and
expired users being cut off, the `unavailable` retry path, presence spoofing, failed saves that keep a board
loaded until the retry succeeds, Redis-only edits snapshotted on unload, value limits, and board deletion
(including the copy that never got the delete call; `test/pg-store.test.ts` checks the foreign-key mapping).
