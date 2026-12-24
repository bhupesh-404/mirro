# Mirro contracts

Single source of truth for how the services talk to each other. Every service follows this file.
If code and this file disagree, fix one of them in the same change.

Services:

| Service | Folder | Language | Port (local) |
|---|---|---|---|
| Web client | `web/` | React + Vite + TypeScript | 5173 (dev server) |
| API | `backend/api` | Java 21, Spring Boot 4 WebFlux | 8080 |
| AI worker | `backend/worker` | Java 21, Spring Boot 4 | 8081 (health only) |
| Realtime CRDT engine | `realtime/` | Node 22 + TypeScript, Hocuspocus + Yjs | 1234 (WebSocket), 1235 (internal HTTP) |
| PostgreSQL | - | - | 5432 |
| Redis (optional) | - | - | 6379, only to link 2 realtime copies |

Public routing (Caddy in production, Vite proxy in dev): `/api/*` -> API, `/ws` -> realtime WebSocket, everything else -> web app.
`/internal/*` routes are never exposed publicly.

---

## 1. Environment variables

| Variable | Used by | Example | Meaning |
|---|---|---|---|
| `DATABASE_HOST` / `DATABASE_PORT` / `DATABASE_NAME` / `DATABASE_USER` / `DATABASE_PASSWORD` | api, worker, realtime | `localhost` / `5432` / `mirro` / `mirro` / `mirro` | PostgreSQL connection |
| `JWT_SECRET` | api, realtime | 32+ random chars | HS256 key for all JWTs |
| `INTERNAL_SECRET` | api, worker, realtime | random | Value of the `X-Internal-Secret` header on `/internal/*` calls |
| `EVAL_HOOKS_ENABLED` | api, web (via `/api/config`) | `true` | Enables `POST /api/eval/session` and `?token=` board links |
| `REALTIME_INTERNAL_URL` | api, worker | `http://localhost:1235` | Realtime engine internal HTTP base URL |
| `API_INTERNAL_URL` | realtime | `http://localhost:8080` | API base URL for the role check |
| `REALTIME_PORT` / `REALTIME_INTERNAL_PORT` | realtime | `1234` / `1235` | Realtime listen ports |
| `REDIS_URL` | realtime | `redis://localhost:6379` | Optional. When set, realtime copies sync through Redis |
| `AI_PROVIDER` | api, worker | `claude`, `ollama` or `stub` | Which AI provider runs the jobs; empty means `stub`. A provider whose settings are missing falls back to the stub with a warning. `/api/config` reports the provider asked for |
| `ANTHROPIC_API_KEY` / `CLAUDE_MODEL` | worker | `sk-ant-...` / `claude-opus-5-5` | Claude settings (`AI_PROVIDER=claude`). `AI_MODEL` is still read as an old name for `CLAUDE_MODEL` |
| `OLLAMA_API_KEY` / `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | worker | key / `https://ollama.com` / `gpt-oss:120b` | Ollama settings (`AI_PROVIDER=ollama`). Ollama Cloud needs the key; a local server (`http://localhost:11434`) does not. The model is required
| `AI_RATE_PER_MINUTE` / `AI_RATE_PER_DAY` | api | `5` / `50` | Per-user AI job limits |
| `PUBLIC_BASE_URL` | api | `https://mirro.example.com` | Used to build share-link URLs |

---

## 2. Auth

- All tokens are JWTs signed with HS256 using `JWT_SECRET`.
- Claims: `sub` (user id, UUID string), `name`, `email`, `iat`, `exp` (7 days).
- Clients send `Authorization: Bearer <token>`.
- SSE endpoints (`GET .../events`, `GET /api/notifications/stream`) also accept `?access_token=<token>`, because `EventSource` cannot set headers.
- The realtime WebSocket receives the same token through the Hocuspocus provider `token` option.
- Permission-denied reasons from the realtime engine: `invalid-token` and `no-access` are final; `unavailable` (the role check failed after retries) means the client retries.
- The realtime engine re-checks every open WebSocket every 15 s (token `exp` and a fresh role from section 8). When the token expired, access was removed, or the role crossed the edit line (owner/editor <-> commenter/viewer) it closes the socket with code 4205 and reason `token-expired`, `access-revoked` or `role-changed`; the provider reconnects and authenticates again with the current role. A deleted board's sockets are closed with code 4404, reason `board-deleted` (final: reconnecting gets `no-access`).

## 3. Roles

`owner` > `editor` > `commenter` > `viewer`.

| Action | Minimum role |
|---|---|
| View board, read objects, see cursors, read comments, list versions | viewer |
| Add / resolve comments | commenter |
| Create / change / delete objects, save or restore versions, run or undo AI | editor |
| Share links, change or remove member roles, rename or delete the board | owner |

A board and a workspace always keep at least one owner: a change that would leave none is refused with 409.

Role on a board = `board_members.role` if present, otherwise `workspace_members.role` for the board's workspace, otherwise no access.
Share links grant `editor`, `commenter` or `viewer` (never `owner`). Accepting a link upserts `board_members` with the link role, never lowering an existing higher role.

---

## 4. Board document (Yjs) — the CRDT schema

One Yjs document per board. Hocuspocus document name = the board id as a **lower-case** UUID string; other spellings are refused.

```
Y.Doc
├── "objects": Y.Map<objectId, Y.Map>     one entry per object
└── "meta":    Y.Map                       { title: string }
```

Each object is a `Y.Map` with these keys:

| Key | Type | Notes |
|---|---|---|
| `id` | string | Random id (21-char nanoid). Same as the key in `objects` |
| `type` | string | `sticky`, `rect`, `ellipse`, `text`, `connector`, `frame` |
| `x`, `y`, `w`, `h` | number | World coordinates. For a free connector the line runs from (`x`,`y`) to (`x+w`,`y+h`); `w`/`h` may be negative |
| `text` | **Y.Text** | Note, shape or frame title text. Concurrent typing merges per character |
| `fill` | string | Hex colour, e.g. `#FFE58F` |
| `stroke` | string | Hex colour |
| `fontSize` | number | Default 18 (sticky/text), 16 (shapes), 20 (frame title) |
| `z` | number | Stacking order; new object = current max + 1. Ties break by `id` |
| `frameId` | string or null | Frame the object sits in |
| `from`, `to` | string or null | Connector only: ids of attached objects. When set, the endpoint follows that object's centre |
| `createdBy` | string | User id, or `ai` for AI-created objects |
| `createdAt`, `updatedAt` | number | Epoch milliseconds |

Extra keys: callers may send other fields whose names match `^[a-zA-Z][a-zA-Z0-9_]{0,40}$` with string, number, boolean or null values. They are stored as plain values and returned as-is.

Defaults on create (when not given):

| type | w | h | fill | stroke |
|---|---|---|---|---|
| sticky | 200 | 200 | `#FFE58F` | `#E0C35C` |
| rect | 160 | 100 | `#FFFFFF` | `#1F2937` |
| ellipse | 160 | 100 | `#FFFFFF` | `#1F2937` |
| text | 240 | 40 | `transparent` | `transparent` |
| connector | 120 | 0 | `transparent` | `#1F2937` |
| frame | 640 | 420 | `#F8FAFC` | `#94A3B8` |

`x` and `y` default to 0, `text` to `""`.

The same table, with `fontSize`, is in [`shape-defaults.json`](shape-defaults.json). The web client and the realtime engine each keep their own copy, and Java keeps the list of types. A test on each side fails if it differs from that file.

Limits (REST and AI writes): numbers must be finite; `x`, `y`, `w`, `h` within ±1e7; `z` within ±1e12; `fontSize` 1-1000; `text` at most 20,000 characters. `frameId`, `from` and `to` are not checked against existing objects (a missing endpoint is drawn as a free end).

### JSON form of an object (REST and internal API)

All keys of the Y.Map flattened to plain JSON, with `text` as a plain string:

```json
{"id":"V1StGXR8_Z5jdHi6B-myT","type":"sticky","x":100,"y":80,"w":200,"h":200,"text":"Idea","fill":"#FFE58F","stroke":"#E0C35C","fontSize":18,"z":3,"frameId":null,"from":null,"to":null,"createdBy":"8b3e...","createdAt":1766300000000,"updatedAt":1766300000000}
```

### Transaction origins

| Origin | Who |
|---|---|
| The provider / local client object | Browser edits (each browser's `Y.UndoManager` tracks only its own local origin) |
| `"rest:<userId>"` | Edits made through the REST object endpoints |
| `"ai:<jobId>"` | One AI result. Exactly one transaction per AI job |
| `"ai-undo:<jobId>"` | Undo of an AI result (fallback path) |
| `"restore:<userId>"` | Version restore |

---

## 5. Public REST API (Java API, prefix `/api`)

Errors always use this JSON body: `{"error":"not_found","message":"Board not found"}` with status 400 (`bad_request`), 401 (`unauthorized`), 403 (`forbidden`), 404 (`not_found`), 409 (`conflict`), 429 (`rate_limited`).
JSON field names are camelCase **except** the eval session response, which uses the exact snake_case keys from the brief.

### 5.1 Test hooks (exact shapes from the brief — do not change)

`POST /api/eval/session` — no auth. 404 unless `EVAL_HOOKS_ENABLED=true`. Status 200.
Creates 4 new users, a workspace and a board; board members owner, editor, commenter, viewer.

```json
{"board_id":"<uuid>","owner_token":"<jwt>","editor_token":"<jwt>","commenter_token":"<jwt>","viewer_token":"<jwt>"}
```

`GET /api/boards/{board_id}/objects` — viewer+. Status 200.
```json
{"objects":[{"id":"...","type":"sticky","x":0,"y":0,"w":200,"h":200,"text":"","...":"..."}]}
```
Sorted by `z`, then `id`.

`POST /api/boards/{board_id}/objects` — editor+. Status 200. Body: `{"type":"sticky|rect|ellipse|text|connector|frame","x":0,"y":0,"w":200,"h":200,"text":"..."}` plus optional fields from section 4. Response `{"id":"..."}`.
400 if `type` is missing or unknown, or a field has the wrong type or is out of range (section 4 limits).

A `board_id` that is not a UUID gives 404 on all four object routes. On object POST and PATCH a body sent without a JSON `Content-Type` (missing, form type or `text/plain`) is still read as JSON.

`PATCH /api/boards/{board_id}/objects/{id}` — editor+. Status 200. Body: any subset of the object fields (not `id`, `createdBy`, `createdAt`). `text` replaces the whole text. Response: the full updated object JSON.

`DELETE /api/boards/{board_id}/objects/{id}` — editor+. Status 204. Also deletes connectors attached to it.

All four go through the realtime engine (section 7), so open browsers see them live.

### 5.2 Auth and config

| Method and path | Auth | Body | Response |
|---|---|---|---|
| `POST /api/auth/signup` | none | `{email,name,password}` (password 8+ characters and at most 72 UTF-8 bytes, else 400) | `{token,user:{id,email,name}}` — 409 if email taken |
| `POST /api/auth/login` | none | `{email,password}` | `{token,user}` — 401 if wrong |
| `GET /api/auth/me` | user | | `{id,email,name}` |
| `GET /api/config` | none | | `{evalHooks:boolean, aiProvider:string}` (`claude`, `ollama`, `stub`, …) |
| `GET /api/health` | none | | `{status:"ok"}` |

Signing up also creates a personal workspace "My workspace" with the user as owner.

### 5.3 Workspaces, boards, members, share links

| Method and path | Min role | Body | Response |
|---|---|---|---|
| `GET /api/workspaces` | user | | `[{id,name,role}]` |
| `POST /api/workspaces` | user | `{name}` | `{id,name,role:"owner"}` |
| `GET /api/workspaces/{id}/boards` | workspace member | | `[{id,title,role,updatedAt}]` — boards the user can see |
| `POST /api/workspaces/{id}/boards` | workspace editor | `{title}` | `{id,title,workspaceId,role}` |
| `POST /api/workspaces/{id}/members` | workspace owner | `{email,role}` | `{userId,name,email,role}` — 404 if no such user; 409 if it would leave no owner |
| `GET /api/boards/shared` | user | | `[{id,title,role,updatedAt}]` — boards reached only through board membership (boards in the user's own workspaces are listed under the workspace, not here) |
| `GET /api/boards/{id}` | viewer | | `{id,title,workspaceId,role}` |
| `PATCH /api/boards/{id}` | owner | `{title}` | board |
| `DELETE /api/boards/{id}` | owner | | 204; tells the realtime engine, then deletes the board and all its data (cascade) |
| `GET /api/boards/{id}/members` | viewer | | `[{userId,name,email,role}]` (board + workspace members, effective role) |
| `PUT /api/boards/{id}/members/{userId}` | owner | `{role}` | member; 409 if it would leave no owner |
| `DELETE /api/boards/{id}/members/{userId}` | owner | | 204; removes the user's board role (a workspace role stays); 404 if they have none; 409 if it would leave no owner |
| `POST /api/boards/{id}/share-links` | owner | `{role}` | `{token,role,url}` (`url` = `PUBLIC_BASE_URL/share/<token>`) |
| `GET /api/boards/{id}/share-links` | owner | | `[{token,role,url,createdAt}]` |
| `DELETE /api/boards/{id}/share-links/{token}` | owner | | 204 |
| `GET /api/share/{token}` | user | | `{boardId,boardTitle,role}` |
| `POST /api/share/{token}/accept` | user | | `{boardId,role}` |

### 5.4 Version history

| Method and path | Min role | Body | Response |
|---|---|---|---|
| `GET /api/boards/{id}/versions` | viewer | | `[{id,label,kind,objectCount,createdAt,createdByName}]` newest first |
| `POST /api/boards/{id}/versions` | editor | `{label}` | `{id}` |
| `POST /api/boards/{id}/versions/{versionId}/restore` | editor | | `{restored:true}` |

### 5.5 Comments and notifications

| Method and path | Min role | Body | Response |
|---|---|---|---|
| `GET /api/boards/{id}/comments` | viewer | | `[{id,objectId,parentId,authorId,authorName,body,mentions,resolved,createdAt}]` oldest first |
| `POST /api/boards/{id}/comments` | commenter | `{objectId?,parentId?,body,mentions?:[userId]}` | comment |
| `PATCH /api/boards/{id}/comments/{commentId}` | commenter | `{resolved}` | comment |
| `DELETE /api/boards/{id}/comments/{commentId}` | author or owner | | 204 |
| `GET /api/notifications` | user | | `[{id,type,boardId,boardTitle,commentId,actorName,preview,read,createdAt}]` newest first, max 50 |
| `POST /api/notifications/{id}/read` | user | | 204 |
| `POST /api/notifications/read-all` | user | | 204 |

Notification types: `mention` (you were @mentioned) and `reply` (someone replied in a thread you wrote in). Mentions are only kept for users who can view the board. Nobody is notified about their own comment.

### 5.6 AI facilitator

| Method and path | Min role | Body | Response |
|---|---|---|---|
| `POST /api/boards/{id}/ai/jobs` | editor | see below | 202 `{id,type,status:"queued"}`; 429 when over the rate limit |
| `GET /api/boards/{id}/ai/jobs` | viewer | | `[{id,type,status,progress,stage,result,error,userName,createdAt}]` newest first, max 20 |
| `GET /api/boards/{id}/ai/jobs/{jobId}` | viewer | | job |
| `POST /api/boards/{id}/ai/jobs/{jobId}/undo` | editor | | `{undone:true}`; allowed for `succeeded` jobs and for `failed` non-critique jobs that reached the apply step (progress >= 70, the result may be on the board); otherwise 409, and 409 when the engine has nothing to undo |

Job request bodies:

- `{"type":"cluster","objectIds":["..."]}` — at least 2 sticky notes.
- `{"type":"diagram","prompt":"draw the architecture of a URL shortener","x":0,"y":0}` — `x`,`y` optional placement hint (world coords).
- `{"type":"summary"}`
- `{"type":"critique"}` (bonus) — the AI leaves comments on objects; its undo deletes those comments.

Job statuses: `queued` -> `running` -> `succeeded` | `failed`; a succeeded (or failed-after-apply) job can become `undone`.
Worker restarts: on a graceful shutdown the worker puts its unfinished jobs back to `queued` (progress 0, stage "Queued"); at startup it does the same for `running` jobs not updated for 30 s. A job that had already reached the apply step (progress >= 70) is failed instead, and stays undoable. A sweep still fails any job left `running` for 5 minutes.
`progress` is 0-100; `stage` is a short human label ("Reading board", "Asking the AI", "Placing shapes", "Done").
`result` (succeeded): cluster `{themes:[{label,noteIds}],frameIds}`, diagram `{title,nodeCount,edgeCount,frameId}`, summary `{summary,actionItems:[string],frameId}`, critique `{commentIds}`.

### 5.7 Live events (Server-Sent Events)

`GET /api/boards/{id}/events` (viewer) and `GET /api/notifications/stream` (user). `Content-Type: text/event-stream`.
Each event has `event:` = the type below and `data:` = JSON. A comment line `: ping` is sent every 20 s.

| event | data | Sent on |
|---|---|---|
| `ai_job` | `{jobId,boardId,type,status,progress,stage}` | board stream |
| `comment` | `{boardId,commentId,objectId,action:"created"|"updated"|"deleted"}` | board stream |
| `version` | `{boardId}` | board stream |
| `notification` | `{notificationId}` | the recipient's notification stream |
| `resync` | `{"reason":"events_missed"}` | both streams, after the API's event listener reconnected to PostgreSQL (events may have been missed) |

The board stream also carries the caller's own `notification` events, so an open board needs one stream; the web client opens the separate notification stream only on pages without a board. Clients close their streams while the browser tab is hidden and reopen them when it is shown (browsers allow only 6 HTTP/1.1 connections per site, and each open stream holds one).
Clients reopen a closed stream with backoff (1 s up to 30 s) and refetch comments, versions, AI jobs and notifications on every (re)open and on `resync`. While any AI job on the board is `queued` or `running`, the client also polls the job list every 5 s.

---

## 6. Events between Java services (PostgreSQL LISTEN/NOTIFY)

Channel `mirro_events`. Payload = JSON (keep under 7 KB):

```json
{"type":"ai_job","boardId":"...","userId":null,"data":{"jobId":"...","type":"cluster","status":"running","progress":30,"stage":"Asking the AI"}}
```

`type` is one of `ai_job`, `comment`, `version`, `notification` (with `userId` set for `notification`).
The API keeps one dedicated LISTEN connection and fans events out to SSE subscribers.

Channel `mirro_ai_jobs`: payload = job id. Sent by the API when it queues a job. The worker LISTENs and also polls every 2 s as a fallback, claiming jobs with
`UPDATE ai_jobs SET status='running', started_at=now(), updated_at=now() WHERE id = (SELECT id FROM ai_jobs WHERE status='queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`.

---

## 7. Realtime engine internal HTTP API (port 1235)

Every request carries `X-Internal-Secret: <INTERNAL_SECRET>`; otherwise 401. JSON in and out. Errors use the same `{"error","message"}` shape.
All writes run inside one `doc.transact(fn, origin)`, so they reach every connected browser at once and are saved like browser edits.
The engine loads the document from the database if it is not in memory, and keeps it loaded for at least 30 s after the call.
Writes to a board whose row no longer exists answer 404 `not_found`.
Write routes (objects POST/PATCH/DELETE, `ai/apply`, `ai/undo`, version restore) answer only after the change is written to `board_updates`. If that write fails, the change is already live in every browser, stays in memory, is retried every 5 s, and the call still succeeds (failing it would make the caller apply it twice).

| Method and path | Body | Response |
|---|---|---|
| `GET /internal/health` | | `{status:"ok"}` |
| `GET /internal/boards/{boardId}/objects` | | `{objects:[...]}` sorted by `z`, `id` |
| `POST /internal/boards/{boardId}/objects` | `{userId, object:{...}}` | `{id}`; 400 on validation error |
| `PATCH /internal/boards/{boardId}/objects/{objectId}` | `{userId, patch:{...}}` | `{object:{...}}`; 404 if missing |
| `DELETE /internal/boards/{boardId}/objects/{objectId}` | `{userId}` | 204; 404 if missing |
| `POST /internal/boards/{boardId}/ai/apply` | `{jobId, operations:[...]}` | `{created:[ids], updated:[ids], deleted:[ids], undoData:{...}}` |
| `POST /internal/boards/{boardId}/ai/undo` | `{jobId, undoData?:{...}}` | `{undone:true}`; a repeated undo of the same job is a no-op `{undone:true}`; 409 `undo_unavailable` when the engine holds no undo manager for the job and `undoData` is missing or empty |
| `POST /internal/boards/{boardId}/versions` | `{userId, label}` | `{id}` (a manual snapshot) |
| `POST /internal/boards/{boardId}/versions/{versionId}/restore` | `{userId}` | `{restored:true}` |
| `POST /internal/boards/{boardId}/compact` | | `{snapshotId}` |
| `DELETE /internal/boards/{boardId}` | | 204 even if the board is not loaded; 404 if the id is not a lower-case UUID. Closes every WebSocket to the board (code 4404, reason `board-deleted`), drops unsaved changes and unloads without saving. The API calls it before deleting the board row |

AI operations (applied in order, in one transaction with origin `ai:<jobId>`):

```json
[{"op":"create","object":{"id":"optional-client-id","type":"frame","x":0,"y":0,"w":600,"h":400,"text":"Theme"}},
 {"op":"update","id":"<objectId>","patch":{"x":40,"y":60,"frameId":"<id>"}},
 {"op":"delete","id":"<objectId>"}]
```

A `create` may carry its own `id` so later operations in the same list can refer to it (for example a connector's `from`/`to`).

`undoData` (returned by apply, stored by the worker in `ai_jobs.undo_data`, sent back on undo):

```json
{"created":["id1","id2"],"updated":{"id3":{"x":{"before":10,"after":40},"text":{"before":"a","after":"b"}}},"deleted":{"id4":{"...full object JSON...":""}}}
```

Undo rule: if the engine still holds a `Y.UndoManager` for the job (tracking only origin `ai:<jobId>`), it calls `undo()`, which reverts only the AI's own changes and keeps later human edits.
Otherwise (engine restarted) it applies `undoData` in one transaction with origin `ai-undo:<jobId>`: delete created objects that still exist; for each updated field, set `before` only if the current value still equals `after`; re-create deleted objects.

---

## 8. Java API internal endpoint (for the realtime engine)

`GET /internal/boards/{boardId}/members/{userId}/role` with `X-Internal-Secret` -> `{"role":"editor"}`; 404 if the board does not exist or the user has no access.
Served on the API's port, but Caddy never routes `/internal/*`.
Called on every WebSocket connect (granted roles cached 10 s) and every 15 s per board and user with an open connection (uncached). Transport errors and 5xx are retried: 3 attempts, about 8 s in total.

---

## 9. Database (owned by Flyway in `backend/api/src/main/resources/db/migration`)

```sql
users(id uuid pk, email text unique not null, name text not null, password_hash text not null, created_at timestamptz)
workspaces(id uuid pk, name text not null, owner_id uuid fk users, created_at timestamptz)
workspace_members(workspace_id uuid fk, user_id uuid fk, role text check in (owner,editor,commenter,viewer), pk(workspace_id,user_id))
boards(id uuid pk, workspace_id uuid fk, title text not null, created_by uuid fk users, created_at, updated_at)   -- updated_at: also set by realtime with every saved edit
board_members(board_id uuid fk, user_id uuid fk, role text check, pk(board_id,user_id))
share_links(token text pk, board_id uuid fk, role text check in (editor,commenter,viewer), created_by uuid fk, created_at, revoked boolean default false)
board_updates(id bigserial pk, board_id uuid fk, data bytea not null, created_at)            -- written by realtime
board_snapshots(id bigserial pk, board_id uuid fk, data bytea not null, upto_update_id bigint not null,
                label text, kind text check in (auto,manual,restore), object_count int, created_by uuid null, created_at)  -- written by realtime
comments(id uuid pk, board_id uuid fk, object_id text null, parent_id uuid null fk comments, author_id uuid fk users,
         body text not null, mentions uuid[] not null default '{}', resolved boolean default false, created_at)
notifications(id uuid pk, user_id uuid fk, board_id uuid fk, comment_id uuid fk null, type text, actor_id uuid null,
              preview text, read_at timestamptz null, created_at)
ai_jobs(id uuid pk, board_id uuid fk, user_id uuid fk, type text,   -- cluster, diagram, summary or critique: checked by the API, not the database (V3)
        status text check in (queued,running,succeeded,failed,undone), progress int default 0, stage text,
        input jsonb not null, result jsonb, undo_data jsonb, error text, created_at, started_at, finished_at,
        updated_at timestamptz default now())   -- updated_at: set by the claim and every progress save (V2)
```

All foreign keys to boards use `ON DELETE CASCADE`. Indexes: `board_updates(board_id,id)`, `board_snapshots(board_id,id desc)`, `comments(board_id,created_at)`, `notifications(user_id,created_at desc)`, `ai_jobs(status,created_at)`, `ai_jobs(board_id,created_at desc)`; and (V2) `boards(workspace_id)`, `board_members(user_id)`, `workspace_members(user_id)`, `share_links(board_id)`, `comments(parent_id)`, `notifications(comment_id)`.
A fixed system user `00000000-0000-0000-0000-0000000000a1` ("Mirro AI", unusable password hash) authors AI critique comments.

Storage rules (realtime engine):
- Updates are batched per board about once a second: `Y.mergeUpdates(pending)` -> one `board_updates` row, which also sets `boards.updated_at`.
- Load = newest snapshot + `board_updates` with `id > upto_update_id`, in id order.
- Compaction: when a board has more than 500 update rows since its newest snapshot, or 10 minutes have passed with new rows, write a snapshot (`kind='auto'`) of the full state, then delete rows with `id <= upto_update_id`. Keep the newest 30 `auto` snapshots per board and every `manual` one.
- Restore: build the old document in memory and write the difference into the live document as one transaction (`restore:<userId>`), so it syncs and is undoable.
- A board is never unloaded with unsaved changes: the save before unload must succeed, otherwise the board stays in memory and saving is retried every 5 s. The exception is a deleted board: when an insert hits the foreign key to `boards` and the row is gone, its unsaved changes are dropped, its connections are closed with `board-deleted`, and it unloads (this also covers the copy that did not get the DELETE call).
- A copy that applied changes from the other copy through Redis writes an `auto` snapshot (compaction) when it unloads the board, so those changes are stored even if the copy that made them crashed before saving.

---

## 10. Web routes

| Path | Page |
|---|---|
| `/login`, `/signup` | Auth |
| `/` | Workspaces and boards |
| `/board/{id}`, `/boards/{id}`, `/b/{id}` | Board (the id is lower-cased). Accepts `?token=<jwt>` when `evalHooks` is true, or when `/api/config` cannot be read after retries: the token is used for this tab and removed from the address bar |
| `/share/{token}` | Accept a share link, then open the board |

Presence (Yjs awareness state): `{ user: { id, name, color }, cursor: { x, y } | null, selection: [objectId] }`, world coordinates, sent at most every 50 ms.
The engine overwrites `user.id` and `user.name` from the connection's token, drops any single presence state over 16 KB, and limits WebSocket messages to 32 MiB.
