import { expect, test } from '@playwright/test';
import {
  closeModal,
  expectGoldieOrientation,
  openGoldieGameplayHelp,
  expectDockReservedMapSpace,
  enterTtown,
  expectMapRendered,
  expectMinimumTouchTarget,
  expectNoSeriousOrCriticalAxeViolations,
  expectNoSevereOverflow,
  installPageErrorGuard,
  openDockPanel,
  saveQaScreenshot,
  setUiPolishMode,
  trackRequestedUrls,
} from './qa-helpers';

const viewports = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'landscape', width: 844, height: 390 },
] as const;

const qaUniversityId = process.env.QA_UNIVERSITY_ID ?? 'thu_town';
const expectedTileset =
  qaUniversityId === 'pku_town'
    ? '/assets/pku/v2/pku_core_tileset.png'
    : '/assets/tsinghua/tsinghua_core_tileset.png';

for (const viewport of viewports) {
  test(`RC front-end sweep ${viewport.name}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const guard = installPageErrorGuard(page);
    const requestedUrls = trackRequestedUrls(page);

    await enterTtown(page);
    await expect(page.getByTestId('webgame-menu-button')).toBeVisible();
    await expectGoldieOrientation(page);
    await expectMapRendered(page);
    expect(requestedUrls.some((url) => url.includes(expectedTileset))).toBe(true);
    expect(
      requestedUrls.some((url) =>
        url.includes('/assets/sponsor-board/campus-supporters-board-garden-v3.webp'),
      ),
    ).toBe(process.env.VITE_TTOWN_SPONSOR_BOARD === 'true');

    await setUiPolishMode(page, true);
    await expect(page.getByTestId('webgame-map-slot')).toBeVisible();
    await expectMinimumTouchTarget(
      page.locator('[data-testid="webgame-menu-button"], [data-testid^="webgame-dock-"]'),
    );
    await expectDockReservedMapSpace(page);

    await expectNoSeriousOrCriticalAxeViolations(page, '.webgame-shell-v11');
    await saveQaScreenshot(page, `${qaUniversityId}-${viewport.name}-home`);
    await expectNoSevereOverflow(page);

    await page.getByTestId('webgame-menu-button').click();
    const menu = page.getByTestId('webgame-modal-menu');
    await expect(menu).toBeVisible();
    await expect(menu).not.toContainText(/Progress saves automatically|进度会自动保存/);
    await expect(page.getByTestId('webgame-menu-edit-profile')).toBeVisible();
    await expect(page.getByTestId('webgame-menu-sign-out')).toBeVisible();
    await expect(page.getByTestId('webgame-menu-continue')).toHaveCount(0);
    await expect(page.getByTestId('webgame-menu-save')).toHaveCount(0);
    await expectMinimumTouchTarget(page.locator('[role="dialog"] button'));
    await page.getByTestId('webgame-menu-settings').click();
    await expect(page.getByTestId('webgame-modal-settings')).toBeVisible();
    await page.getByTestId('webgame-settings-language-zh').click();
    await page.getByTestId('webgame-settings-language-en').click();
    await expectMinimumTouchTarget(page.locator('[role="dialog"] button'));
    await closeModal(page);

    await openGoldieGameplayHelp(page);
    await expect(page.getByTestId('goldie-help-modal')).toBeVisible();
    await expectMinimumTouchTarget(page.locator('[role="dialog"] button'));
    await closeModal(page);

    await page.getByTestId('webgame-dock-social-square').click();
    const socialSquare = page.getByTestId('webgame-modal-social-square');
    await expect(socialSquare).toBeVisible();
    await expect(socialSquare.getByTestId('signal-tab-discover')).toBeVisible();
    await expect(socialSquare.getByTestId('signal-tab-responses')).toBeVisible();
    await expect(socialSquare.getByTestId('signal-tab-mine')).toBeVisible();
    await expect(socialSquare.getByTestId('signal-tab-forum')).toBeVisible();
    const materials = await socialSquare.locator('.signal-panel').evaluate((panel) => ({
      paper: getComputedStyle(panel).getPropertyValue('--signal-paper'),
      wood: getComputedStyle(panel).getPropertyValue('--signal-wood'),
    }));
    expect(materials.paper).toContain('/ai-town/assets/social/textures/parchment.png');
    expect(materials.wood).toContain('/ai-town/assets/social/textures/walnut.png');
    await closeModal(page);

    await openDockPanel(page, 'webgame-dock-contacts', 'webgame-modal-contacts');
    const president = page.getByRole('button', { name: /President|校长/ }).first();
    await expect(president).toBeVisible();
    await president.click();
    const contactReady = page
      .getByTestId('webgame-contact-start')
      .or(page.getByTestId('webgame-contact-message-input'));
    await expect(contactReady).toBeVisible();
    await expect(page.getByTestId('webgame-contact-session-loading')).toHaveCount(0);
    await expect(page.getByTestId('webgame-contact-draft-issue')).toHaveCount(0);
    await expectMinimumTouchTarget(page.locator('[role="dialog"] button'));
    await expectNoSeriousOrCriticalAxeViolations(page, '[data-testid="webgame-modal-contacts"]');
    await saveQaScreenshot(page, `${qaUniversityId}-${viewport.name}-contacts`);
    await closeModal(page);

    await page.getByTestId('webgame-menu-button').click();
    await page.getByTestId('webgame-menu-bulletin').click();
    await expect(page.getByTestId('webgame-modal-bulletin')).toContainText(
      /暂无公告|No announcements yet/,
    );
    await expectNoSeriousOrCriticalAxeViolations(page, '[data-testid="webgame-modal-bulletin"]');
    await closeModal(page);

    await expectNoSevereOverflow(page);
    guard.assertClean();
  });
}
