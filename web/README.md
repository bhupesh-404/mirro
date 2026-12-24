# Mirro web client

The browser app of Mirro: an infinite whiteboard where many people edit at once, edits made offline merge on
reconnect, and an AI facilitator clusters notes, draws diagrams and summarises the board.

React 19 + Vite 8 + TypeScript, Konva (react-konva) for the canvas, Yjs + Hocuspocus for realtime sync,
y-indexeddb for the offline copy, TanStack Query for REST data. It follows `../contracts/CONTRACTS.md`.

## Scripts

| Command | What it does |
|---|---|
| `npm install` | Install dependencies (Node 22, npm 10) |
| `npm run dev` | Dev server on http://localhost:5173 |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run typecheck` | `tsc --noEmit` over the app and tests |
| `npm test` | Unit tests (Vitest) |

### Dev proxy

`vite.config.ts` forwards, like Caddy does in production:

- `/api/*` to `http://localhost:8080` (Java API). Server-Sent Events stream through unbuffered.
- `/ws` to `ws://localhost:1234` (Hocuspocus realtime engine), as a WebSocket.

So the app only ever talks to its own origin. Start the API and the realtime engine, then `npm run dev`.

### Docker

`Dockerfile` builds `dist/` and copies it into `/srv` of a `caddy:2` image. The Caddyfile comes from the infra
(`infra/Caddyfile`); it must route `/api/*` to the API (with `flush_interval -1` so SSE is not buffered),
`/ws` to the realtime engine, and fall back to `/index.html` for client routes (`try_files {path} /index.html`).

## Features

- **Auth**: sign up, sign in, sign out; the token lives in `localStorage` and `/api/auth/me` runs on load.
  A board link with `?token=<jwt>` signs in that tab only (`sessionStorage`) when `GET /api/config` reports
  `evalHooks: true` (or when the config cannot be read after retries); the token is then removed from the
  address bar. Any 401 signs the user out and returns to `/login?next=<page>`.
- **Home**: workspaces with their boards, "Shared with me", create workspace and board.
  `/board/:id`, `/boards/:id` and `/b/:id` open a board (the id is lower-cased); `/share/:token` shows the
  invitation and accepts it.
- **Canvas**: pan (wheel, Space + drag, hand tool, middle button), zoom 10%-400% around the cursor
  (Ctrl/Cmd + wheel or pinch), zoom buttons, fit to content (Shift+1), a dotted grid that scales.
  Tools: select V, hand H, sticky N, rectangle R, ellipse O, text T, connector L, frame F.
  Click to place with the contract defaults, or drag to size rectangles, ellipses and frames.
  Double-click empty canvas for a sticky note.
- **Editing**: click, Shift+click and marquee selection; drag to move (the whole selection moves together);
  resize handles; Delete/Backspace; Ctrl+A select all; Ctrl+D duplicate; arrow keys nudge (Shift for 10 px);
  colour swatches. Double-click an object to edit its text in place; a text box left empty is removed.
- **Connectors**: drag from one object to another for an attached arrow that follows both objects and stops at
  their edges, or between two empty points for a free arrow. A connector whose objects are gone becomes a
  free arrow.
- **Frames**: drawn behind everything, with a title. Objects dropped, nudged or dictated inside get its
  `frameId`; moving the frame moves them and anything else lying fully inside it (for example notes created
  through the REST API).
- **Undo / redo per user**: Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y, and toolbar buttons. Only your own changes are
  undone, never someone else's or the AI's.
- **Realtime and presence**: live edits, cursors with names, other people's selections outlined in their colour,
  and an avatar stack.
- **Offline**: every board is also kept in IndexedDB (one copy per user, deleted on sign-out), so edits made
  offline survive a reload and merge when the connection returns. The badge shows Connected, Reconnecting or
  Offline (changes saved locally). If the server cannot check access for a moment, the client keeps retrying
  ("Reconnecting") instead of showing "No live access"; when an owner changes your role, the board reconnects
  and the tools switch to match.
- **Roles**: viewers and commenters get a read-only board (tools hidden); commenters can still comment.
- **Comments**: threads on the selected object or on the board, replies, resolve and reopen, @mentions with
  autocomplete, counts drawn on commented objects, live updates from the board event stream (which reconnects
  by itself and refetches what it may have missed). A board page uses one event stream (it also carries your
  notifications), and streams pause while the tab is hidden, so many open tabs never use up the browser's
  connections.
- **Notifications**: bell with unread count, live from the notification stream; a click opens the board at the
  comment.
- **History**: version list, "Save version", "Restore" with confirmation.
- **AI facilitator**: cluster selected notes, text to diagram (placed at the view centre), summarise board,
  critique design; live progress bars (with a 5 s poll as a fallback); "Undo AI change", also offered in a
  message at the bottom of the board when your job finishes; rate limits explained. New AI content is placed
  in empty space.
- **Share** (owner): links per role with copy and revoke; members and their roles.
- **Export**: PNG, SVG and PDF of the whole board (errors are shown). **Templates**: Retrospective and User
  journey, placed in the nearest empty space to the view centre.
- **Voice to sticky notes** (Chrome and Edge): each spoken phrase becomes a note in the empty space nearest the view
  centre, inside a frame if one is there. Listening continues through pauses until you click again, or until
  about a minute of silence.

## How it works

```
src/
  api/          fetch client, one file per feature with its calls and types, query keys, SSE hook
  auth/         token storage, eval link token, AuthProvider, login/signup pages, route guard
  home/         workspaces and boards
  share/        /share/:token page
  notifications/ bell + list
  board/
    shapes/     one file per shape: name, icon, shortcut, defaults, outline and text area
    model/      pure board logic: object schema, Yjs read/write, BoardEditor (all local edits),
                ObjectStore (Yjs -> immutable Map), geometry, connectors, scene (culling, hit test, frames),
                text diff, templates
    sync/       BoardSession (Y.Doc + IndexedDB + Hocuspocus), connection state, presence
    canvas/     Konva stage, object and connector nodes, transformer, gestures, text editor overlay,
                presence layer
    chrome/     toolbar, top bar, zoom controls, selection bar, menus
    panels/     comments, history, AI (one file per AI feature in ai/features/), share
    export/     SVG built from object data, rasterised to PNG and PDF
test/           unit tests, in the same folders as the code they test in src/
```

**Imports.** `api`, `ui`, `board/model` and `board/shapes` each have an `index.ts`. Outside those folders, import from the folder
(`from '../api'`), not from a file inside it, so files can move or split without touching the code that uses them.
Inside the folder, import the file directly, which keeps circular imports out.

**One description per shape.** The toolbar, shortcuts, canvas, drag preview, text editor, arrows, comments and exports all
read `board/shapes/`. A shape's `outline` is a rectangle, an ellipse or a list of corner points, so a triangle needs no new
drawing code. Connectors are the exception: they follow other shapes, so `ConnectorNode` and `model/connectors.ts` hold
their geometry.

**One writer.** Every change this browser makes goes through `BoardEditor`, and each method is one
`doc.transact(fn, origin)` with this browser's own origin object. The `Y.UndoManager` tracks only that origin,
which is why Ctrl+Z never undoes a remote, REST or AI edit. Drags and resizes are grouped into one undo step
however long they last.

**Text merges per character.** Note text is a `Y.Text`. The textarea sends each edit as the smallest splice
(common prefix and suffix kept, the middle replaced), so two people typing in the same note both keep their
characters. Remote changes update the textarea in place and move the caret with the change.

**Rendering 2,000 objects.** `ObjectStore` keeps an immutable `Map<id, object>` and, on each Yjs change, re-reads
only the objects that changed, so unchanged objects keep their identity and their memoised Konva nodes skip
rendering. Remote bursts are applied once per animation frame. Only objects inside a culling area around the
view are drawn; that area is snapped to a grid, so panning inside a cell does not re-render the object layer at
all. Text is skipped when zoomed out below 30%. Cursors draw on their own non-listening layer. The grid is a CSS
background.

## Tests

All tests are in `test/`, which mirrors `src/`: `src/board/model/scene.ts` is tested by
`test/board/model/scene.test.ts`. `npm test` covers the pure logic: text diff to Y.Text operations (including concurrent edits in two documents
merging), world/screen transforms and culling, connector geometry, object defaults, the incremental object map
and the store's batching, the editor (connector cleanup, duplicate, per-user undo, gesture grouping), frame
membership, templates, mentions and comment threads, AI job events, presence parsing, SVG export, and the
UI reducer.
