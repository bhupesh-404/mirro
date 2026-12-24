import { expect, test } from '@playwright/test';
import { newSession, openBoard } from './helpers';

test('fit to content keeps clear of an open side panel', async ({ browser, request }) => {
  const session = await newSession(request);
  for (const x of [0, 2000]) {
    const res = await request.post(`/api/boards/${session.board_id}/objects`, {
      headers: { Authorization: `Bearer ${session.owner_token}` },
      data: { type: 'sticky', x, y: 0, w: 200, h: 200, text: `at ${x}` },
    });
    expect(res.status()).toBe(200);
  }
  const page = await openBoard(browser, session, session.owner_token);
  await page.getByRole('button', { name: 'Version history' }).click();
  const panel = (await page.getByRole('complementary', { name: 'Version history' }).boundingBox())!;
  await page.getByRole('button', { name: 'Fit to content' }).click();

  // With everything selected, the notes are found by their own colour, right up to the panel's edge.
  const shot = await page.screenshot({ clip: { x: 0, y: 100, width: panel.x, height: 600 } });
  const columns = await page.evaluate(async (png) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const found = new Set<number>();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 240 && data[i + 1] > 210 && data[i + 1] < 240 && data[i + 2] < 160) found.add((i / 4) % image.width);
    }
    return [...found].sort((a, b) => a - b);
  }, shot.toString('base64'));
  const gaps = columns.filter((x, i) => i > 0 && x - columns[i - 1] > 50);
  expect(gaps).toHaveLength(1); // both notes are in the visible part
  expect(columns.at(-1)!).toBeLessThan(panel.x - 40);
});

test('the home page shows when a board was last edited', async ({ browser, request }) => {
  const session = await newSession(request);
  const headers = { Authorization: `Bearer ${session.editor_token}` };
  const lastEdited = async () => {
    const boards = await (await request.get('/api/boards/shared', { headers })).json();
    return Date.parse(boards.find((b: { id: string }) => b.id === session.board_id).updatedAt);
  };
  const before = await lastEdited();

  const page = await openBoard(browser, session, session.editor_token);
  await page.keyboard.press('r');
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(600, 450, { steps: 5 });
  await page.mouse.up();
  await expect.poll(lastEdited).toBeGreaterThan(before);
});
