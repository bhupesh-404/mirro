import { expect, test } from '@playwright/test';
import { addSticky, newSession, openBoard } from './helpers';

test('the export menu can be used while a side panel is open', async ({ browser, request }) => {
  const session = await newSession(request);
  const page = await openBoard(browser, session, session.owner_token);
  await addSticky(page, 400, 300, 'export me');
  await page.getByRole('button', { name: 'Version history' }).click();

  await page.getByRole('button', { name: 'Export board' }).click();
  // The click fails if the panel covers the menu.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('SVG vector').click({ timeout: 5_000 })]);
  expect(download.suggestedFilename()).toMatch(/\.svg$/);
});
