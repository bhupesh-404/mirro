// Many users writing through the test endpoints at once, then a check that nothing was lost.
//
// Usage (Node 22, no dependencies):
//   node tests/load/concurrent-writes.mjs --base http://localhost:8080 --writers 20 --per-writer 25
//
// Exit code 0 = every check passed.
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: process.env.BASE_URL ?? 'http://localhost:8080' },
    writers: { type: 'string', default: '20' },
    'per-writer': { type: 'string', default: '25' },
  },
});
const base = args.base.replace(/\/$/, '');
const writers = Number(args.writers);
const perWriter = Number(args['per-writer']);

const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${message}`);
  if (!ok) failures.push(message);
};

async function call(method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const started = Date.now();
const session = await call('POST', '/api/eval/session');
check(session.status === 200, `POST /api/eval/session -> ${session.status}`);
const expectedKeys = ['board_id', 'commenter_token', 'editor_token', 'owner_token', 'viewer_token'];
check(
  JSON.stringify(Object.keys(session.json ?? {}).sort()) === JSON.stringify(expectedKeys),
  'session response has exactly the five keys from the brief',
);
const boardId = session.json.board_id;
const objectsPath = `/api/boards/${boardId}/objects`;
const writerTokens = [session.json.owner_token, session.json.editor_token];

// Phase 1: every writer creates its own sticky notes, all writers at the same time.
const idsByWriter = Array.from({ length: writers }, () => []);
await Promise.all(
  idsByWriter.map(async (ownIds, w) => {
    const token = writerTokens[w % writerTokens.length];
    for (let i = 0; i < perWriter; i += 1) {
      const res = await call('POST', objectsPath, token, {
        type: 'sticky', x: (w % 10) * 220, y: Math.floor(w / 10) * 2000 + i * 70, w: 200, h: 60, text: `w${w}-${i}`,
      });
      if (res.status === 200 && res.json?.id) ownIds.push(res.json.id);
      else failures.push(`create w${w}-${i} -> ${res.status}`);
    }
  }),
);
const createdIds = idsByWriter.flat();
check(createdIds.length === writers * perWriter, `created ${createdIds.length}/${writers * perWriter} objects concurrently`);

// Phase 2: every writer changes a DIFFERENT field of the SAME object at the same time.
const shared = createdIds[0];
await Promise.all(
  Array.from({ length: writers }, (_, w) =>
    call('PATCH', `${objectsPath}/${shared}`, writerTokens[w % 2], { [`k${w}`]: w }),
  ),
);

// Phase 3: everyone moves their own first note at once.
await Promise.all(
  Array.from({ length: writers }, (_, w) =>
    call('PATCH', `${objectsPath}/${idsByWriter[w][0] ?? shared}`, writerTokens[w % 2], { x: 5000 + w }),
  ),
);

const read = await call('GET', objectsPath, session.json.viewer_token);
check(read.status === 200, `viewer can GET objects -> ${read.status}`);
const objects = read.json?.objects ?? [];
const byId = new Map(objects.map((o) => [o.id, o]));
check(createdIds.every((id) => byId.has(id)), 'every created object is on the board');
const sharedObject = byId.get(shared) ?? {};
check(
  Array.from({ length: writers }, (_, w) => sharedObject[`k${w}`] === w).every(Boolean),
  'concurrent PATCHes to different fields of one object all survived',
);
check(
  objects.every((o) => ['id', 'type', 'x', 'y', 'w', 'h', 'text'].every((k) => k in o)),
  'every object has id, type, x, y, w, h, text',
);

// Phase 4: roles are enforced on the server.
const viewerWrite = await call('POST', objectsPath, session.json.viewer_token, { type: 'rect', x: 0, y: 0, w: 10, h: 10, text: '' });
check(viewerWrite.status === 403, `viewer POST is rejected -> ${viewerWrite.status}`);
const commenterWrite = await call('PATCH', `${objectsPath}/${shared}`, session.json.commenter_token, { x: 1 });
check(commenterWrite.status === 403, `commenter PATCH is rejected -> ${commenterWrite.status}`);
const anonymous = await call('GET', objectsPath);
check(anonymous.status === 401, `no token is rejected -> ${anonymous.status}`);
const badType = await call('POST', objectsPath, session.json.owner_token, { type: 'triangle', x: 0, y: 0, w: 1, h: 1, text: '' });
check(badType.status === 400, `unknown type is rejected -> ${badType.status}`);

console.log(`\nBoard ${boardId}: ${objects.length} objects, ${((Date.now() - started) / 1000).toFixed(1)} s`);
if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log('\nAll checks passed');
