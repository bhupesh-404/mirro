# Mirro

A realtime whiteboard where many people edit the same canvas at once, with an AI facilitator built in.

**Live app:** https://mirro-board.up.railway.app

- **Edit together:** changes appear live, and edits made offline merge when you reconnect.
- **Ask the AI:** group sticky notes into themes, turn a sentence into a diagram, or summarise the board with action items.

How it works and why: [ARCHITECTURE.md](ARCHITECTURE.md). Exact rules between the services: [contracts/CONTRACTS.md](contracts/CONTRACTS.md).

| Part | Folder | Built with |
|---|---|---|
| Web client | [`web/`](web/README.md) | React 19, Vite, Konva, Yjs |
| API | [`backend/api`](backend/README.md) | Java 21, Spring Boot 4 WebFlux |
| AI worker | [`backend/worker`](backend/README.md) | Java 21, Spring Boot 4; Claude, Ollama or an offline stub |
| Realtime engine | [`realtime/`](realtime/README.md) | Node 22, TypeScript, Hocuspocus, Yjs |
| Storage | | PostgreSQL, Redis |

## Feature status

| Requirement | Status |
|---|---|
| **M1** Sign-in, workspaces, boards, four roles checked on the server, share links | Done |
| **M2** Infinite canvas: notes, shapes, text, connectors, frames, select, move, resize, per-user undo | Done |
| **M3** Live sync, named cursors, 10+ editors at once, reconnect, offline edits merge | Done |
| **M4** Snapshots, version history with restore, 2,000-object board loads in under 2 s | Done |
| **M5** Comment threads on objects, @mentions, live notifications | Done |
| **M6** AI themes, text to diagram, board summary, with live progress and undo | Done |
| **G1** Export to PNG, SVG and PDF; retro and user journey templates | Done |
| **G2** Smooth panning with 2,000 objects | Done |
| **Bonus** AI critique of a system design, left as comments | Done |
| **Bonus** Voice to sticky notes | Done, in Chrome and Edge (Brave blocks the speech service) |
| **Bonus** Two realtime servers linked by Redis | Built, not yet tested with two live copies |

**What doesn't work yet**
- No rotation and no copy/paste.
- If two people drag the same object at the same moment, the last move wins.
- The AI is tested with a live model on Ollama. The Claude provider is tested against a mock server only.

## Test logins

Password for all three: `mirro-demo-2026`. They share the board "Product retro".

| Email | Role |
|---|---|
| `alice@mirro.test` | Owner |
| `bob@mirro.test` | Editor |
| `carol@mirro.test` | Viewer |

Sign in with them on the live app. To create them on another server, run `node scripts/create-demo-accounts.mjs --base https://<host>`.

## Test endpoints

On when `EVAL_HOOKS_ENABLED=true`. Send `Authorization: Bearer <token>`.

| Endpoint | What it does |
|---|---|
| `POST /api/eval/session` | Creates a board with four users. Returns `board_id`, `owner_token`, `editor_token`, `commenter_token`, `viewer_token` |
| `GET /api/boards/{board_id}/objects` | Lists the objects on the board |
| `POST /api/boards/{board_id}/objects` | Creates an object from `type`, `x`, `y`, `w`, `h`, `text`. Returns its `id` |
| `PATCH /api/boards/{board_id}/objects/{id}` | Changes the fields you send. Returns the object |

- `type` is one of `sticky`, `rect`, `ellipse`, `text`, `connector`, `frame`.
- These writes use the same path as the canvas, so open browsers see them live.
- To open a board as one of the four users: `https://<host>/board/<board_id>?token=<token>`.

## Run it locally

You need Windows, Node 22 and JDK 21. Docker is not needed; a local PostgreSQL is started for you.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev.ps1 -JavaHome "C:\path\to\jdk-21"
```

This builds everything, opens one window per service and serves the app at http://localhost:5173.

**AI:** the default is an offline stub, so every AI feature works without a key. For a real model, copy `.env.example` to `.env` and set one of these:

| Provider | Settings |
|---|---|
| Ollama | `AI_PROVIDER=ollama`, `OLLAMA_API_KEY`, `OLLAMA_MODEL=gpt-oss:120b` |
| Claude | `AI_PROVIDER=claude`, `ANTHROPIC_API_KEY` |

If a setting is missing, the worker uses the stub and says why in its log.

## Deploy

The same Docker images run on Railway or on your own server.

### Railway (the live app)

One project with five services. Each one builds from its folder in this repository.

| Service | Root directory | Settings of its own |
|---|---|---|
| `Postgres` | Railway's PostgreSQL | None |
| `realtime` | `/realtime` | `API_INTERNAL_URL` |
| `api` | `/backend` | `APP=api`, `PORT=8080`, `REALTIME_INTERNAL_URL`, `PUBLIC_BASE_URL`, `AI_PROVIDER`, `EVAL_HOOKS_ENABLED=true` |
| `worker` | `/backend` | `APP=worker`, `REALTIME_INTERNAL_URL` and the AI settings above |
| `web` | `/web` | `DOMAIN=:8080`, `PORT=8080`, `API_UPSTREAM`, `REALTIME_UPSTREAMS` |

- `realtime`, `api` and `worker` also need the `DATABASE_*` settings and `INTERNAL_SECRET`. `realtime` and `api` need `JWT_SECRET`.
- Services reach each other at `<service>.railway.internal`. Only `web` has a public address.
- There is one realtime copy, so Redis is not needed.

### Your own server

Everything runs on one Linux server with Docker Compose.

1. Point a domain at the server and open ports 80 and 443.
2. Copy `.env.example` to `.env` and fill in:
   - `JWT_SECRET` and `INTERNAL_SECRET` (random, 32+ characters each)
   - `DATABASE_PASSWORD`
   - `DOMAIN` and `PUBLIC_BASE_URL=https://<DOMAIN>`
   - the AI settings above
3. Start it:

   ```bash
   docker compose -f infra/docker-compose.yml --env-file .env up -d --build
   ```

4. Schedule the nightly backup (`infra/backup.sh`; the cron line is inside) and point an uptime monitor at `https://<DOMAIN>/api/health`.

Caddy gets the HTTPS certificate by itself. Use HTTPS: over plain HTTP, browsers allow only 6 connections per site, which limits how many boards can be open at once.

<details>
<summary>Oracle Cloud: open the ports in two places</summary>

Add ingress rules for TCP 80 and 443 to the subnet's security list, then open them on the server:

```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

</details>

## Tests

| What | Command |
|---|---|
| Java API and worker | `cd backend; .\gradlew.bat build` |
| Realtime engine | `cd realtime; npm test` |
| Web client | `cd web; npm test` |
| Many people writing at once | `node tests/load/concurrent-writes.mjs --base http://localhost:8080` |
| 2,000-object board | `node tests/load/seed-2000.mjs --base http://localhost:8080` |
| AI, versions, comments, sharing | `node tests/smoke/features.mjs --base http://localhost:8080` |
| Browser tests | `cd tests/e2e; npm install; npx playwright install chromium; npx playwright test` |

GitHub runs the first three on every push. It also starts the full Docker setup and runs the AI, versions, comments and sharing checks on it. The last four need the app running.

## AI usage log

I planned and reviewed this project. AI wrote the implementation and helped me test it. The tool was Claude Code (Claude Opus 5.5 and 5.6).

| Step | Who | What was done |
|---|---|---|
| **1. Planning** (21 Dec) | Me, with AI drafting the documents | I set the scope and made the main choices: a reactive Spring Boot backend, a separate Node service for realtime sync, and one free server for hosting. AI wrote up the plan and the service contracts, and I reviewed them |
| **2. Implementation** (21 to 23 Dec) | AI | Wrote the web client, API, AI worker, realtime engine and deployment files from that plan |
| **3. Review and changes** (22 to 24 Dec) | Me, with AI making the edits | I reviewed the result and asked for changes: AI providers that can be swapped with one setting, Ollama support, web tests moved out of the source folder, one API file per feature, shared folders imported through one index file, and each shape and AI feature described in one place |
| **4. Testing** (21 to 24 Dec) | AI, directed by me | Wrote and ran the automated tests, load tests and browser tests, clicked through 38 cases in Chrome, then went through the live app in Chrome and fixed what that found |
| **5. Deployment** (24 Dec) | AI, directed by me | Put the app on Railway from my account and ran the tests again on the live link. I chose to host it there and entered the secret keys myself |

**What testing found, and the fix**

| Problem | Fix |
|---|---|
| A fourth open board tab stopped loading | Each tab now uses one live connection instead of two |
| AI diagrams were hard to read, with arrows running through boxes | New layout that keeps arrows and labels clear of boxes |
| AI jobs could stay "running" forever after a restart | Unfinished jobs go back in the queue |
| Removing someone's edit access didn't affect boards they had open | Open connections are checked again every 15 s |
| PDF exports were 20 MB | Images inside the PDF are now compressed |
| The AI's critique comments seemed missing until you clicked the right object | The comments panel lists every comment on the board, and one click shows its object |
| People with Mirro in a background tab blinked off and on | A background tab now keeps telling the others it is there |
