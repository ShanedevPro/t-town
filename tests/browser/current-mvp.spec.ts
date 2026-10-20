import { expect, Page, test } from '@playwright/test';
import { closeModal, enterTtown, expectGoldieOrientation } from './qa-helpers';

test('current MVP browser smoke', async ({ page }) => {
  test.setTimeout(180_000);

  await enterTtown(page);

  await expect(page.getByTestId('webgame-map-slot')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('webgame-menu-button')).toBeVisible();
  await expectGoldieOrientation(page);

  for (const name of ['issues', 'council', 'campus-overview', 'bulletin'])
    await expect(page.getByTestId(`webgame-dock-${name}`)).toHaveCount(0);

  await clickTestId(page, 'webgame-dock-contacts');
  await expect(page.getByTestId('webgame-modal-contacts')).toBeVisible();
  await closeModal(page);

  await clickTestId(page, 'webgame-menu-button');
  await clickTestId(page, 'webgame-menu-bulletin');
  await expect(page.getByTestId('webgame-modal-bulletin')).toContainText(
    /暂无公告|No announcements yet/,
  );
  await closeModal(page);
});

async function clickTestId(page: Page, testId: string) {
  await expect(page.getByTestId(testId)).toBeVisible({ timeout: 15_000 });
  await page.getByTestId(testId).click();
}
