import { expect, test } from '@playwright/test';
import { addSticky, boardObjects, newSession, openBoard } from './helpers';

const NOTES_PER_BROWSER = 5;

test('six browsers editing at once lose no edits', async ({ browser, request }) => {
  const session = await newSession(request);
  const writers = [session.owner_token, session.editor_token];
  const pages = await Promise.all(Array.from({ length: 6 }, (_, i) => openBoard(browser, session, writers[i % 2])));

  await Promise.all(
    pages.map(async (page, i) => {
      for (let k = 0; k < NOTES_PER_BROWSER; k += 1) {
        await addSticky(page, 160 + k * 200, 140 + i * 90, `b${i}-n${k}`);
      }
    }),
  );

  const expected = pages.flatMap((_, i) => Array.from({ length: NOTES_PER_BROWSER }, (_, k) => `b${i}-n${k}`));
  await expect
    .poll(async () => (await boardObjects(request, session)).map((o) => o.text).sort())
    .toEqual(expected.sort());
});

test('a REST edit appears live in every open browser and survives reload', async ({ browser, request }) => {
  const session = await newSession(request);
  const page = await openBoard(browser, session, session.editor_token);

  const created = await request.post(`/api/boards/${session.board_id}/objects`, {
    headers: { Authorization: `Bearer ${session.owner_token}` },
    data: { type: 'sticky', x: 0, y: 0, w: 200, h: 200, text: 'from REST' },
  });
  expect(created.status()).toBe(200);
  const { id } = await created.json();

  const patched = await request.patch(`/api/boards/${session.board_id}/objects/${id}`, {
    headers: { Authorization: `Bearer ${session.owner_token}` },
    data: { text: 'patched over REST' },
  });
  expect(patched.status()).toBe(200);

  // The browser's own edit lands next to the REST one on the same board.
  await addSticky(page, 400, 300, 'from browser');
  await expect
    .poll(async () => (await boardObjects(request, session)).map((o) => o.text).sort())
    .toEqual(['from browser', 'patched over REST']);

  await page.reload();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  expect((await boardObjects(request, session)).length).toBe(2);
});

test('an edit made offline merges when the browser reconnects', async ({ browser, request }) => {
  const session = await newSession(request);
  const offline = await openBoard(browser, session, session.owner_token);
  const online = await openBoard(browser, session, session.editor_token);

  await offline.context().setOffline(true);
  await expect(offline.getByText(/offline|reconnecting/i).first()).toBeVisible();
  await addSticky(offline, 300, 200, 'made offline');
  await addSticky(online, 600, 200, 'made online');

  await offline.context().setOffline(false);
  await expect
    .poll(async () => (await boardObjects(request, session)).map((o) => o.text).sort(), { timeout: 30_000 })
    .toEqual(['made offline', 'made online']);
});

test('a viewer cannot change the board', async ({ browser, request }) => {
  const session = await newSession(request);
  const viewer = await openBoard(browser, session, session.viewer_token);
  await expect(viewer.getByText(/view only/i)).toBeVisible();

  await viewer.keyboard.press('n');
  await viewer.mouse.click(400, 300);
  await viewer.waitForTimeout(1500);
  expect(await boardObjects(request, session)).toEqual([]);
});
