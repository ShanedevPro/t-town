import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import {
  closeModal,
  enterTtown,
  expectDockReservedMapSpace,
  expectMapRendered,
  expectMinimumTouchTarget,
  expectNoSeriousOrCriticalAxeViolations,
  expectNoSevereOverflow,
  installQaStorageOriginBridge,
  installPageErrorGuard,
  saveQaScreenshot,
  openCampusBlackboard,
  trackRequestedUrls,
} from './qa-helpers';

test('frontend finish features and supporter operations work end to end', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => localStorage.setItem('ttown:language:v2', 'en'));
  const guard = installPageErrorGuard(page);
  const requestedUrls = trackRequestedUrls(page);
  await installQaStorageOriginBridge(page);
  await enterTtown(page);
  await expectMapRendered(page);

  const runSuffix = `${Date.now()}`;
  const activeSupporterOne = `Campus Foundation ${runSuffix}`;
  const activeSupporterTwo = `Student Lab ${runSuffix}`;
  const futureSupporter = `Future Partner ${runSuffix}`;
  const now = Date.now();
  const startsAt = campusDateTimeInput(now - 5 * 60_000);
  const endsAt = campusDateTimeInput(now + 24 * 60 * 60_000);

  await openAdmin(page);
  await expect(page).toHaveURL(/\/admin\/applications$/);
  const navigation = page.locator('#admin-navigation');
  await expect(navigation.getByRole('link')).toHaveCount(7);
  await navigation.getByRole('link', { name: /^(Invitations|内测邀请)$/ }).click();
  await expect(page).toHaveURL(/\/admin\/invitations$/);
  await expect(page.locator('.admin-account')).toContainText('THU-Town');
  const invitationStatus = page.getByLabel(/Filter invitations by status|按状态筛选邀请/);
  await invitationStatus.selectOption('invited');
  await expect(invitationStatus).toHaveValue('invited');
  await invitationStatus.selectOption('all');
  await navigation.getByRole('link', { name: /^(Campus blackboard|校园黑板报)$/ }).click();
  await expect(page).toHaveURL(/\/admin\/sponsors$/);
  await page.reload();
  await expect(
    page.getByRole('heading', { name: /^(Campus blackboard|校园黑板报)$/, level: 1 }),
  ).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);

  // These requests omit simulated identity and must remain unauthenticated.
  const backend = process.env.QA_CONVEX_URL;
  expect(backend).toBeTruthy();
  const publicStatus = await page.request.post(`${backend}/api/query`, {
    data: { path: 'campusAdmin:getAdminStatus', args: {}, format: 'json' },
  });
  expect(await publicStatus.json()).toMatchObject({ status: 'success', value: { isAdmin: false } });
  const denied = await page.request.post(`${backend}/api/query`, {
    data: { path: 'sponsors:listAcknowledgementsForAdmin', args: {}, format: 'json' },
  });
  expect(await denied.json()).toMatchObject({ status: 'error' });

  await createAndPublishCampaign(page, {
    sponsorName: activeSupporterOne,
    headlineEn: 'A more open campus',
    startsAt,
    endsAt,
  });
  await createAndPublishCampaign(page, {
    sponsorName: activeSupporterTwo,
    headlineEn: 'Building with students',
    startsAt,
    endsAt,
  });
  await createAndPublishCampaign(page, {
    sponsorName: futureSupporter,
    headlineEn: 'Coming to campus soon',
    startsAt: campusDateTimeInput(now + 60 * 60_000),
    endsAt: campusDateTimeInput(now + 2 * 60 * 60_000),
  });
  await expect(record(page, activeSupporterOne)).toContainText(/Visible|展示中/);
  await expect(record(page, activeSupporterTwo)).toContainText(/Visible|展示中/);
  await expect(record(page, futureSupporter)).toContainText(/Scheduled|待展示/);
  // Status is now inline and ordering uses move buttons instead of a numeric filter/editor.
  await record(page, activeSupporterTwo)
    .getByRole('button', { name: /move up|上移/ })
    .click();
  await expect(page.getByRole('status')).toContainText(/Order updated|顺序已更新/);
  const displayedNames = await page.locator('.ack-admin-records li strong').allTextContents();
  expect(displayedNames.indexOf(activeSupporterTwo)).toBeLessThan(
    displayedNames.indexOf(activeSupporterOne),
  );

  // The feedback/contact editor is exercised as an unsaved preview, without sending mail.
  await page.getByRole('button', { name: /^(Get in touch|联系我们)$/ }).click();
  await page.getByLabel(/Contact email|联系邮箱/).fill('qa-feedback@example.org');
  await page.getByLabel(/Show email|显示邮箱/).check();
  await expect(
    page.locator('.ack-admin-preview a[href="mailto:qa-feedback%40example.org"]'),
  ).toBeVisible();
  await page.getByLabel(/Show email|显示邮箱/).uncheck();
  await expect(page.locator('.ack-admin-preview a[href^="mailto:"]')).toHaveCount(0);
  await page.getByLabel(/Show email|显示邮箱/).check();
  await expect(page.getByRole('button', { name: /Save settings|保存设置/ })).toBeEnabled();
  await saveQaScreenshot(page, 'frontend-finish-admin-contact-preview');
  await returnToCampus(page);

  await page.setViewportSize({ width: 844, height: 390 });
  await expectDockReservedMapSpace(page);
  await expectNoSevereOverflow(page);
  const mapSlot = page.getByTestId('webgame-map-slot');
  await expect(mapSlot).toHaveAttribute('data-atmosphere-enabled', 'true');
  await expect(mapSlot).toHaveAttribute('data-atmosphere-phase', /dawn|day|golden|dusk|night/);
  await expect(page.locator('.webgame-hud-status')).toContainText(/\d{2}:\d{2}/);
  await page.getByTestId('webgame-menu-button').click();
  await page.getByTestId('webgame-menu-settings').click();
  await page.getByTestId('webgame-settings-atmosphere-day').click();
  await expect(mapSlot).toHaveAttribute('data-atmosphere-phase', 'day');
  await page.getByTestId('webgame-settings-atmosphere-night').click();
  await expect(mapSlot).toHaveAttribute('data-atmosphere-phase', 'night');
  await page.getByTestId('webgame-settings-atmosphere-auto').click();
  await expectMinimumTouchTarget(page.locator('[role="dialog"] button'));
  await closeModal(page);

  await openCampusBlackboard(page);
  const sponsorDialog = page.getByTestId('webgame-modal-sponsors');
  const thanks = sponsorDialog.locator('.supporter-thanks');
  await expect(sponsorDialog).toBeVisible();
  const controls = thanks.locator('.partner-carousel-controls');
  await controls.locator('.partner-carousel-dot').first().click();
  const publicNames: string[] = [];
  for (let i = 0; i < 2; i++) {
    publicNames.push((await thanks.locator('.partner-poster-fallback strong').textContent())!);
    await expect(thanks).not.toContainText(futureSupporter);
    if (i === 0) await controls.locator('.partner-carousel-dot').nth(1).click();
  }
  expect(publicNames).toContain(activeSupporterOne);
  expect(publicNames).toContain(activeSupporterTwo);
  expect(publicNames.indexOf(activeSupporterTwo)).toBeLessThan(
    publicNames.indexOf(activeSupporterOne),
  );
  const supporterLink = thanks.getByRole('link').filter({ hasText: activeSupporterOne });
  await expect(supporterLink).toHaveAttribute('href', 'https://example.org/qa-supporter');
  await expect(supporterLink).toHaveAttribute('target', '_blank');
  await expect(supporterLink).toHaveAttribute('rel', 'noopener noreferrer');
  const artwork = supporterLink.locator('img');
  await expect(artwork).toBeVisible();
  await expect
    .poll(() =>
      artwork.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
    )
    .toBe(true);
  await artwork.evaluate((image) => image.dispatchEvent(new Event('error')));
  await expect(artwork).toBeHidden();
  await expect(supporterLink).toContainText('A more open campus');
  await expect(supporterLink).toContainText(
    'Thank you for supporting the open T-Town campus experiment.',
  );
  await expectNoSeriousOrCriticalAxeViolations(page, '[data-testid="webgame-modal-sponsors"]');
  await expectNoSevereOverflow(page);
  await saveQaScreenshot(page, 'frontend-finish-public-supporters');
  expect(
    requestedUrls.some((url) =>
      url.includes('/assets/sponsor-board/campus-supporters-board-garden-v3.webp'),
    ),
  ).toBe(true);

  await closeModal(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await openAdmin(page);
  await page
    .locator('#admin-navigation')
    .getByRole('link', { name: /^(Campus blackboard|校园黑板报)$/ })
    .click();
  for (const name of [activeSupporterOne, activeSupporterTwo, futureSupporter]) {
    const campaign = record(page, name);
    await campaign.getByRole('button', { name: /^(Hide|隐藏)$/ }).click();
    await expect(page.getByRole('status')).toContainText(/Hidden from the board|已从黑板隐藏/);
    await expect(campaign).toContainText(/Hidden|已隐藏/);
    await expect(campaign.getByRole('button', { name: /^(Hide|隐藏)$/ })).toHaveCount(0);
  }
  await returnToCampus(page);
  await openCampusBlackboard(page);
  await expect(sponsorDialog).toContainText(
    /No new posts on the blackboard yet|黑板报还没有新内容/,
  );
  await expect(thanks.locator('.partner-carousel')).toHaveCount(0);
  guard.assertClean();
});

function record(page: Page, sponsorName: string) {
  return page.locator('.ack-admin-records li').filter({ hasText: sponsorName });
}

async function openAdmin(page: Page) {
  await page.getByTestId('webgame-menu-button').click();
  await expect(page.getByTestId('webgame-menu-admin')).toBeVisible();
  await page.getByTestId('webgame-menu-admin').click();
  await expect(page.getByTestId('admin-dashboard')).toBeVisible();
}

async function returnToCampus(page: Page) {
  await page.locator('.admin-header-actions a[href="/ai-town/"]').click();
  await expect(
    page.getByRole('button', { name: /Click to Enter|点击进入|Sign in \/ Register|登录 \/ 注册/ }),
  ).toBeVisible();
  await enterTtown(page);
  await expectMapRendered(page);
}

async function createAndPublishCampaign(
  page: Page,
  campaign: {
    sponsorName: string;
    headlineEn: string;
    startsAt: string;
    endsAt: string;
  },
) {
  await page.getByRole('button', { name: /^(Add supporter|新增支持方)$/ }).click();
  await page
    .getByLabel('Logo')
    .setInputFiles(join(process.cwd(), 'tests/browser/fixtures/sponsor-artwork.webp'));
  await expect(page.locator('.ack-admin-preview img')).toBeVisible();
  await page.getByLabel(/Brand name \(Chinese\)|品牌名称（中文）/).fill(campaign.sponsorName);
  await page.getByLabel(/Brand name \(English\)|品牌名称（英文）/).fill(campaign.sponsorName);
  await page.getByLabel(/Introduction \(Chinese\)|一句话简介（中文）/).fill('共同建设开放校园');
  await page.getByLabel(/Introduction \(English\)|一句话简介（英文）/).fill(campaign.headlineEn);
  await page
    .getByLabel(/Further introduction \(Chinese\)|补充介绍（中文）/)
    .fill('感谢对 T-Town 开放校园实验的支持。');
  await page
    .getByLabel(/Further introduction \(English\)|补充介绍（英文）/)
    .fill('Thank you for supporting the open T-Town campus experiment.');
  await page.getByLabel(/^(Website|官网链接)$/).fill('https://example.org/qa-supporter');
  await page.getByLabel(/Display indefinitely|长期展示/).uncheck();
  await page.getByLabel(/Start \(UTC\+8\)|开始时间（UTC\+8）/).fill(campaign.startsAt);
  await page.getByLabel(/End \(UTC\+8\)|结束时间（UTC\+8）/).fill(campaign.endsAt);
  await page.getByRole('button', { name: /^(Save draft|保存草稿)$/ }).click();
  await expect(page.getByRole('status')).toContainText(/Draft saved|草稿已保存/);
  const campaignRecord = record(page, campaign.sponsorName);
  await expect(campaignRecord).toContainText(/Draft|草稿/);
  await campaignRecord.getByRole('button', { name: /^(Edit|编辑)$/ }).click();
  await expect(page.getByLabel(/Introduction \(English\)|一句话简介（英文）/)).toHaveValue(
    campaign.headlineEn,
  );
  await page.getByRole('button', { name: /Save and publish|保存并发布/ }).click();
  await expect(page.getByRole('status')).toContainText(
    /Published. The game board updates automatically|已发布，游戏黑板会自动更新/,
  );
  await expect(campaignRecord).toContainText(/Visible|Scheduled|展示中|待展示/);
}

function campusDateTimeInput(timestamp: number) {
  return new Date(timestamp + 8 * 60 * 60_000).toISOString().slice(0, 16);
}
