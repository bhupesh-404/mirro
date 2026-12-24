// End-to-end smoke test of the features behind the test endpoints: AI jobs (and their undo), version history,
// comments with mentions and notifications, and share links. Runs against a live API.
//
// Usage (Node 22, no dependencies):
//   node tests/smoke/features.mjs --base http://localhost:8080
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: { base: { type: 'string', default: process.env.BASE_URL ?? 'http://localhost:8080' } },
});
const base = args.base.replace(/\/$/, '');
const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${message}`);
  if (!ok) failures.push(message);
};

async function call(method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForJob(boardId, jobId, token) {
  for (let i = 0; i < 60; i += 1) {
    const { json } = await call('GET', `/api/boards/${boardId}/ai/jobs/${jobId}`, token);
    if (['succeeded', 'failed'].includes(json?.status)) return json;
    await sleep(500);
  }
  return { status: 'timeout' };
}

const { json: session } = await call('POST', '/api/eval/session');
const board = session.board_id;
const owner = session.owner_token;
const objects = async () => (await call('GET', `/api/boards/${board}/objects`, owner)).json.objects;

// --- AI: cluster -----------------------------------------------------------
const notes = ['Login is slow', 'Login fails on mobile', 'Great onboarding', 'Onboarding tour helped', 'Pricing unclear', 'Pricing page confusing'];
const noteIds = [];
for (const [i, text] of notes.entries()) {
  noteIds.push((await call('POST', `/api/boards/${board}/objects`, owner, { type: 'sticky', x: (i % 3) * 220, y: Math.floor(i / 3) * 220, w: 200, h: 200, text })).json.id);
}
const cluster = await call('POST', `/api/boards/${board}/ai/jobs`, owner, { type: 'cluster', objectIds: noteIds });
check(cluster.status === 202, `cluster job queued -> ${cluster.status}`);
const clusterDone = await waitForJob(board, cluster.json.id, owner);
check(clusterDone.status === 'succeeded', `cluster job ${clusterDone.status} ${clusterDone.error ?? ''}`);
const afterCluster = await objects();
const frames = afterCluster.filter((o) => o.type === 'frame');
check(frames.length >= 2, `cluster made ${frames.length} labelled frames`);
check(noteIds.every((id) => afterCluster.find((o) => o.id === id)?.frameId), 'every clustered note sits in a frame');

// A person edits one AI-placed note after the AI ran; undo must keep that edit.
await call('PATCH', `/api/boards/${board}/objects/${noteIds[0]}`, owner, { text: 'Login is slow (edited by a human)' });
const undo = await call('POST', `/api/boards/${board}/ai/jobs/${cluster.json.id}/undo`, owner);
check(undo.status === 200, `undo cluster -> ${undo.status}`);
const afterUndo = await objects();
check(afterUndo.every((o) => o.type !== 'frame'), 'undo removed the AI frames');
check(afterUndo.find((o) => o.id === noteIds[0])?.text === 'Login is slow (edited by a human)', "undo kept the human's later edit");
check(noteIds.every((id) => !afterUndo.find((o) => o.id === id)?.frameId), 'undo put the notes back outside frames');

// --- AI: text to diagram and summary ---------------------------------------
const diagram = await call('POST', `/api/boards/${board}/ai/jobs`, owner, { type: 'diagram', prompt: 'draw the architecture of a URL shortener', x: 2000, y: 0 });
const diagramDone = await waitForJob(board, diagram.json.id, owner);
check(diagramDone.status === 'succeeded', `diagram job ${diagramDone.status} ${diagramDone.error ?? ''}`);
const afterDiagram = await objects();
check(afterDiagram.some((o) => o.type === 'connector' && o.from && o.to), 'diagram made attached connectors');

const summary = await call('POST', `/api/boards/${board}/ai/jobs`, owner, { type: 'summary' });
const summaryDone = await waitForJob(board, summary.json.id, owner);
check(summaryDone.status === 'succeeded', `summary job ${summaryDone.status} ${summaryDone.error ?? ''}`);
check((await objects()).some((o) => o.type === 'frame' && /summary/i.test(o.text)), 'summary frame is on the board');

const viewerAi = await call('POST', `/api/boards/${board}/ai/jobs`, session.viewer_token, { type: 'summary' });
check(viewerAi.status === 403, `viewer cannot run AI -> ${viewerAi.status}`);

// --- Version history ---------------------------------------------------------
const countBefore = (await objects()).length;
const version = await call('POST', `/api/boards/${board}/versions`, owner, { label: 'Before cleanup' });
check(version.status === 200, `save version -> ${version.status}`);
await call('POST', `/api/boards/${board}/objects`, owner, { type: 'rect', x: 0, y: 900, w: 100, h: 100, text: 'added later' });
const versions = (await call('GET', `/api/boards/${board}/versions`, owner)).json;
check(versions.some((v) => v.label === 'Before cleanup'), 'version is listed');
const restore = await call('POST', `/api/boards/${board}/versions/${version.json.id}/restore`, owner);
check(restore.status === 200, `restore -> ${restore.status}`);
const afterRestore = await objects();
check(afterRestore.length === countBefore && !afterRestore.some((o) => o.text === 'added later'), 'restore brought back the saved board');

// --- Comments, mentions and notifications -----------------------------------
const members = (await call('GET', `/api/boards/${board}/members`, owner)).json;
const editor = members.find((m) => m.role === 'editor');
const comment = await call('POST', `/api/boards/${board}/comments`, session.commenter_token, {
  objectId: noteIds[1], body: `@${editor.name} can you look at this?`, mentions: [editor.userId],
});
check(comment.status === 200, `commenter can comment -> ${comment.status}`);
const reply = await call('POST', `/api/boards/${board}/comments`, owner, { objectId: noteIds[1], parentId: comment.json.id, body: 'On it' });
check(reply.status === 200, `owner can reply -> ${reply.status}`);
const editorInbox = (await call('GET', '/api/notifications', session.editor_token)).json;
check(editorInbox.some((n) => n.type === 'mention'), 'mentioned editor got a mention notification');
const commenterInbox = (await call('GET', '/api/notifications', session.commenter_token)).json;
check(commenterInbox.some((n) => n.type === 'reply'), 'commenter got a reply notification');
const viewerComment = await call('POST', `/api/boards/${board}/comments`, session.viewer_token, { body: 'hi' });
check(viewerComment.status === 403, `viewer cannot comment -> ${viewerComment.status}`);

// --- Share links ---------------------------------------------------------------
const email = `smoke-${Date.now()}@mirro.test`;
const outsider = (await call('POST', '/api/auth/signup', undefined, { email, name: 'Smoke Outsider', password: 'password123' })).json.token;
check((await call('GET', `/api/boards/${board}/objects`, outsider)).status === 403, 'a stranger cannot read the board');
const link = await call('POST', `/api/boards/${board}/share-links`, owner, { role: 'commenter' });
check(link.status === 200, `owner created a share link -> ${link.status}`);
const accepted = await call('POST', `/api/share/${link.json.token}/accept`, outsider);
check(accepted.json?.role === 'commenter', `accepting the link grants commenter -> ${accepted.json?.role}`);
check((await call('GET', `/api/boards/${board}/objects`, outsider)).status === 200, 'the stranger can now read the board');

if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log('\nAll feature checks passed');
