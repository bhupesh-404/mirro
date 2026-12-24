// Creates a board with 2,000 objects through the test endpoints, then times reading it back.
// Prints a link that opens the board as its owner, for checking load time and panning in a browser.
//
// Usage (Node 22, no dependencies):
//   node tests/load/seed-2000.mjs --base http://localhost:8080 --web http://localhost:5173 --count 2000
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: process.env.BASE_URL ?? 'http://localhost:8080' },
    web: { type: 'string', default: process.env.WEB_URL ?? 'http://localhost:5173' },
    count: { type: 'string', default: '2000' },
    concurrency: { type: 'string', default: '25' },
  },
});
const base = args.base.replace(/\/$/, '');
const count = Number(args.count);
const concurrency = Number(args.concurrency);

async function call(method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

const types = ['sticky', 'sticky', 'sticky', 'rect', 'ellipse', 'text'];
const colours = ['#FFE58F', '#B7EB8F', '#91D5FF', '#FFADD2', '#D3ADF7'];
const columns = 50;

function objectAt(i) {
  const type = types[i % types.length];
  return {
    type,
    x: (i % columns) * 240,
    y: Math.floor(i / columns) * 240,
    w: type === 'text' ? 200 : 200,
    h: type === 'text' ? 40 : 200,
    text: `Item ${i + 1}`,
    ...(type === 'sticky' ? { fill: colours[i % colours.length] } : {}),
  };
}

const session = await call('POST', '/api/eval/session');
const token = session.owner_token;
const objectsPath = `/api/boards/${session.board_id}/objects`;

const started = Date.now();
let next = 0;
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (next < count) {
      const i = next;
      next += 1;
      await call('POST', objectsPath, token, objectAt(i));
    }
  }),
);
const createSeconds = (Date.now() - started) / 1000;

const readStart = Date.now();
const { objects } = await call('GET', objectsPath, token);
const readMs = Date.now() - readStart;

console.log(`Created ${count} objects in ${createSeconds.toFixed(1)} s (${(count / createSeconds).toFixed(0)} per second)`);
console.log(`GET returned ${objects.length} objects in ${readMs} ms`);
console.log(`\nOpen the board as its owner:\n${args.web.replace(/\/$/, '')}/board/${session.board_id}?token=${token}`);
