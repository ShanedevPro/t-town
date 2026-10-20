import { expect, test } from '@playwright/test';
import { enterTtown, expectMapRendered, installPageErrorGuard, openDockPanel } from './qa-helpers';

test('WebKit mobile public Visitor renders the running campus in the shared shell', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const guard = installPageErrorGuard(page);

  await page.goto('/ai-town');
  await page.getByRole('button', { name: /THU-Town/ }).click();
  await page.getByRole('button', { name: /Click to Enter|点击进入/ }).click();

  const shell = page.getByTestId('visitor-world-shell');
  const canvas = page.getByTestId('visitor-map-slot').locator('canvas');
  await expect(shell).toBeVisible();
  await expect(shell).toHaveAttribute('data-access-mode', 'public');
  await expect(canvas).toBeVisible({ timeout: 30_000 });

  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.5, { steps: 6 });
    await page.mouse.up();
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await shell.getByTestId('visitor-dock-council').click();
  await expect(page.getByTestId('public-preview-council')).toBeVisible();
  await expect(page.getByTestId('public-preview-council')).toContainText(/Council|校务会|治理/);
  guard.assertClean();
});

test('WebKit mobile login, map, and NPC composer smoke', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const guard = installPageErrorGuard(page);

  await enterTtown(page);
  await expectMapRendered(page);
  await openDockPanel(page, 'webgame-dock-contacts', 'webgame-modal-contacts');
  await page
    .getByRole('button', { name: /President|校长/ })
    .first()
    .click();

  const composer = page.getByTestId('webgame-contact-message-input');
  const start = page.getByTestId('webgame-contact-start');
  const contactReady = composer.or(start);
  await expect(contactReady).toBeVisible();
  await expect(page.getByTestId('webgame-contact-session-loading')).toHaveCount(0);
  if (await start.isVisible()) {
    await expect(start).toBeEnabled();
    await start.click();
  }

  await expect(composer.or(page.getByTestId('webgame-npc-interaction'))).toBeVisible();
  await expect(composer).toBeVisible({ timeout: 60_000 });
  await composer.fill('Mobile input smoke');
  await expect(composer).toHaveValue('Mobile input smoke');
  guard.assertClean();
});
