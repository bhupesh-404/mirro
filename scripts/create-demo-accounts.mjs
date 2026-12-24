// Creates the demo logins listed in the README (safe to run again: existing accounts are reused).
//   Alice (owner), Bob (editor), Carol (viewer), all on the board "Product retro" in Alice's workspace.
//
// Usage (Node 22, no dependencies):
//   node scripts/create-demo-accounts.mjs --base https://your-domain
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: process.env.BASE_URL ?? 'http://localhost:8080' },
    password: { type: 'string', default: process.env.DEMO_PASSWORD ?? 'mirro-demo-2026' },
  },
});
const base = args.base.replace(/\/$/, '');
const BOARD_TITLE = 'Product retro';
const people = [
  { name: 'Alice Owner', email: 'alice@mirro.test', role: 'owner' },
  { name: 'Bob Editor', email: 'bob@mirro.test', role: 'editor' },
  { name: 'Carol Viewer', email: 'carol@mirro.test', role: 'viewer' },
];

async function call(method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

async function signUpOrLogIn({ name, email }) {
  const signup = await call('POST', '/api/auth/signup', undefined, { name, email, password: args.password });
  if (signup.status === 200) return signup.json.token;
  const login = await call('POST', '/api/auth/login', undefined, { email, password: args.password });
  if (login.status !== 200) throw new Error(`Could not sign in ${email}: ${login.status} ${JSON.stringify(login.json)}`);
  return login.json.token;
}

const tokens = [];
for (const person of people) tokens.push(await signUpOrLogIn(person));
const [aliceToken] = tokens;

const workspaces = (await call('GET', '/api/workspaces', aliceToken)).json;
const workspace = workspaces.find((w) => w.role === 'owner');
for (const person of people.slice(1)) {
  await call('POST', `/api/workspaces/${workspace.id}/members`, aliceToken, { email: person.email, role: person.role });
}

const boards = (await call('GET', `/api/workspaces/${workspace.id}/boards`, aliceToken)).json;
const board = boards.find((b) => b.title === BOARD_TITLE)
  ?? (await call('POST', `/api/workspaces/${workspace.id}/boards`, aliceToken, { title: BOARD_TITLE })).json;

console.log(`Demo board "${BOARD_TITLE}": ${board.id}`);
console.log(`Password for every demo login: ${args.password}`);
for (const person of people) console.log(`  ${person.role.padEnd(6)}  ${person.email}`);
