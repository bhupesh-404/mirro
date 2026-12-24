import { expect, test, type APIRequestContext } from '@playwright/test';
import { newSession, openBoard, type EvalSession } from './helpers';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function addNote(request: APIRequestContext, session: EvalSession, text: string, x: number): Promise<string> {
  const res = await request.post(`/api/boards/${session.board_id}/objects`, {
    headers: auth(session.owner_token),
    data: { type: 'sticky', x, y: 0, w: 200, h: 200, text },
  });
  expect(res.status()).toBe(200);
  return (await res.json()).id;
}

async function addComment(request: APIRequestContext, session: EvalSession, body: string, objectId?: string): Promise<void> {
  const res = await request.post(`/api/boards/${session.board_id}/comments`, {
    headers: auth(session.commenter_token),
    data: { body, objectId },
  });
  expect(res.status()).toBe(200);
}

test('the comments panel lists every comment, and one click shows its object', async ({ browser, request }) => {
  const session = await newSession(request);
  await addComment(request, session, 'About the first', await addNote(request, session, 'First note', 0));
  await addComment(request, session, 'About the second', await addNote(request, session, 'Second note', 400));
  await addComment(request, session, 'About the board');

  const page = await openBoard(browser, session, session.owner_token);
  await page.getByRole('button', { name: 'Comments', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Comments' });
  await expect(panel.getByRole('article')).toHaveCount(3);

  await panel.getByRole('button', { name: /Second note/ }).click();
  await expect(panel.getByRole('article')).toHaveCount(1);
  await expect(panel.getByText('About the second')).toBeVisible();

  await panel.getByRole('button', { name: 'All comments' }).click();
  await expect(panel.getByRole('article')).toHaveCount(3);
});

test('a full name can be typed in a mention, and the list never covers the text', async ({ browser, request }) => {
  const session = await newSession(request);
  await addComment(request, session, 'Please look');
  const page = await openBoard(browser, session, session.owner_token);
  await page.getByRole('button', { name: 'Comments', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Comments' });
  const list = panel.getByRole('listbox', { name: 'Mention someone' });

  const expectListBeside = async (placeholder: string) => {
    const text = (await panel.getByPlaceholder(placeholder).boundingBox())!;
    const box = (await list.boundingBox())!;
    expect(box.y + box.height <= text.y || box.y >= text.y + text.height).toBe(true);
  };

  await panel.getByPlaceholder('Comment on the board…').click();
  await page.keyboard.type('cc @Eval Ed');
  await expect(list.getByRole('option')).toHaveCount(1);
  await expectListBeside('Comment on the board…');
  await page.keyboard.press('Enter');
  await expect(panel.getByPlaceholder('Comment on the board…')).toHaveValue('cc @Eval Editor ');
  await page.keyboard.press('Control+Enter');
  await expect(panel.getByRole('article')).toHaveCount(2);

  const inbox = await request.get('/api/notifications', { headers: auth(session.editor_token) });
  expect((await inbox.json()).map((n: { type: string }) => n.type)).toEqual(['mention']);

  await panel.getByRole('button', { name: 'Reply' }).first().click();
  await page.keyboard.type('@Eval');
  await expect(list).toBeInViewport({ ratio: 1 });
  await expectListBeside('Reply…');
});
