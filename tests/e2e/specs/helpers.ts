import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';

export interface EvalSession {
  board_id: string;
  owner_token: string;
  editor_token: string;
  commenter_token: string;
  viewer_token: string;
}

export interface BoardObject {
  id: string;
  type: string;
  text: string;
  [key: string]: unknown;
}

export async function newSession(request: APIRequestContext): Promise<EvalSession> {
  const res = await request.post('/api/eval/session');
  expect(res.status()).toBe(200);
  return res.json();
}

export async function boardObjects(request: APIRequestContext, session: EvalSession): Promise<BoardObject[]> {
  const res = await request.get(`/api/boards/${session.board_id}/objects`, {
    headers: { Authorization: `Bearer ${session.viewer_token}` },
  });
  expect(res.status()).toBe(200);
  return (await res.json()).objects;
}

/** Opens the board in a fresh browser (its own context) as the user behind `token`, and waits until it is live. */
export async function openBoard(browser: Browser, session: EvalSession, token: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/board/${session.board_id}?token=${token}`);
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  return page;
}

/** Creates a sticky note with the N tool at a screen position and types its text. */
export async function addSticky(page: Page, x: number, y: number, text: string): Promise<void> {
  await page.keyboard.press('n');
  await page.mouse.click(x, y);
  const editor = page.getByLabel('Edit text');
  await expect(editor).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
  // Clear the selection so its floating toolbar can't cover the next click.
  await page.keyboard.press('Escape');
}
