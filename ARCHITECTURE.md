# Mirro architecture

How Mirro is built, how the hard parts work, and what we traded away. The exact rules between the services are in [contracts/CONTRACTS.md](contracts/CONTRACTS.md).

## The big picture

```mermaid
flowchart LR
    W["Web client<br/>React + Yjs"]
    C["Caddy<br/>HTTPS + routing"]
    A["API<br/>Java"]
    K["AI worker<br/>Java"]
    R["Realtime engine x2<br/>Node + Yjs"]
    P[("PostgreSQL")]
    X[("Redis")]
    M["AI provider<br/>Claude or Ollama"]

    W <-- "requests, live events" --> C
    W <-- "WebSocket" --> C
    C --> A
    C --> R
    A -- "object edits, restore, undo" --> R
    R -- "role check" --> A
    K -- "AI result" --> R
    K --> M
    A <--> P
    K <--> P
    R --> P
    R <--> X
```

| Service | Job |
|---|---|
| **Web client** (`web/`) | The canvas and panels. Keeps its own copy of each open board, also saved in the browser for offline use |
| **API** (`backend/api`) | Sign-in, workspaces, boards, roles, sharing, comments, notifications, versions, AI jobs, live events and the test endpoints |
| **AI worker** (`backend/worker`) | Takes AI jobs from the queue, asks the AI provider, places the result on the board |
| **Realtime engine** (`realtime/`) | The only service that changes a board. Syncs browsers, saves history, applies API and AI edits |
| **PostgreSQL** | All stored data, the job queue, and events between the Java services |
| **Redis** | Only links the two realtime copies |

**Why Node beside Java?** API edits must go through the same live document as the canvas, so the server has to read and change that document (a CRDT, a format that merges edits without conflicts). Yjs, the CRDT library we use, has no production-ready Java version. One small Node service handles the documents and Java does everything else.

## Data model

**The board** is one Yjs document:

```
Y.Doc
├── objects: Y.Map<objectId, Y.Map>   one entry per object
└── meta:    Y.Map                    { title }
```

Each object holds its `id`, `type`, position, size, text, colours, font size, stacking order, frame and timestamps. Connectors also hold `from` and `to`: the ids of the objects they join, or empty for a free line.

**The database:**

| Table | Holds |
|---|---|
| `users` | Accounts, with hashed passwords |
| `workspaces`, `workspace_members` | Workspaces and who is in them |
| `boards`, `board_members` | Boards and each person's role |
| `share_links` | Links that give a role on a board |
| `board_updates` | Every change, saved in small batches |
| `board_snapshots` | Full copies of a board; also the version history |
| `comments`, `notifications` | Threads, mentions and replies |
| `ai_jobs` | AI requests, progress, results and undo data |

## How the hard parts work

### Editing at the same time
- Each object is its own map, so if one person moves a note while another recolours it, both changes stay.
- Text is shared character by character, so two people can type in the same note.
- If two people set the same field at the same moment, Yjs picks one by a fixed rule. Every browser picks the same one.

### Saving and loading
- **Save:** the engine batches changes for about a second, then adds one row to `board_updates`.
- **Load:** the most complete snapshot, plus the updates made after it.
- **Compact:** after 500 updates, or 10 minutes with changes, the engine writes a new snapshot and removes the updates it covers. It keeps every manual version and the newest 30 automatic ones.
- **Database down:** the board stays in memory and saving is retried every 5 s.
- **API and AI edits** are saved before the reply is sent, so a crash can't lose them.

### Restoring a version
The engine saves the current board first, then writes the old version back as a new edit. Everyone sees it live, and the restore can itself be reversed.

### Undo
- **Your own edits:** each browser tracks only its own changes, so Ctrl+Z never undoes someone else's work.
- **AI edits:** each AI result is one tagged change. Any editor can undo it, and anything people changed afterwards stays. If the engine has restarted since, it uses undo data saved with the job.

### Roles
- The API checks the role on every request. The engine checks it on every connection and drops edits from viewers and commenters.
- Open connections are checked again every 15 s, so losing access takes effect without a reload.
- The server sets the name on each cursor, so nobody can appear as someone else.

### Offline and reconnecting
- Edits made offline are kept in the browser and merge on reconnect.
- Live events (comments, notifications, AI progress) reconnect by themselves and refetch anything missed.

### Test endpoints
The object endpoints go API → realtime engine → live document, the same path as AI edits. Open browsers see each write live, and writers at the same moment don't overwrite each other's fields.

## The AI facilitator

1. The API checks the user's limit (5 jobs a minute, 50 a day) and queues the job.
2. A worker takes the job and reads the board. Two workers can't pick up the same queued job.
3. The AI returns structured data such as theme names, or boxes and arrows. It never chooses positions.
4. Our own code lays the result out in free space, keeping arrows clear of boxes.
5. The engine adds it to the board as one edit. Everyone sees progress along the way.

If a worker restarts, unfinished jobs go back in the queue. A job that may already have changed the board is marked failed instead of run again, and it can still be undone.

**Changing the AI provider** takes one setting, `AI_PROVIDER`:

```
AI jobs  →  AiProvider (interface)  →  Claude | Ollama | Stub
```

Each provider is its own package. Adding one, such as OpenAI, means adding a package; the AI jobs don't change. If settings are missing, the worker uses the offline stub and logs a warning.

## Adding a shape or an AI feature

Each is described in one place, and everything else reads from it.

| To add | Write | Then add one line to |
|---|---|---|
| **A shape** | One file in `web/src/board/shapes/` with its name, icon, shortcut, defaults, outline and text area | The web list, the realtime engine, Java's `ObjectType` and `contracts/shape-defaults.json` |
| **An AI feature** | A package in the worker (prompt, answer, offline answer), a rules class in the API and a file in the web AI panel | Java's `AiJobType`, the web request type and the web list |

For shapes, tests fail until every list agrees. For AI features, no AI provider needs to change.

## Trade-offs

| Choice | Why | Cost |
|---|---|---|
| Node engine beside a Java backend | The reliable way to run Yjs on a server | Two languages to build and deploy |
| PostgreSQL as the job queue | One less system to run, and jobs survive restarts | Event messages must stay small |
| Snapshots plus small updates | Fast loads and full history | Compaction code to maintain |
| Our own diagram layout | Small and easy to explain | Less polished than a layout library |
| One copy of each service, as Docker images | Cheap, and the same images run on Railway (the live app) or on one server with Docker Compose | If one copy stops, its part is down until it restarts |

## Known limits

- **Run one AI worker for now.** With two, a restart of one could repeat a job the other is still running.
- **API and AI edits all go to the first realtime copy.** To grow, they would be spread across copies by board.
