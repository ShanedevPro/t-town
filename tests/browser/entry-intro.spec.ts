import { devices, expect, test, type Page } from '@playwright/test';
import { completeCampusProfileIfNeeded, expectNoSeriousOrCriticalAxeViolations, installPageErrorGuard } from './qa-helpers';

async function firstTime(page: Page) {
  await page.goto('/ai-town/');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByRole('button', { name: 'Click to Enter', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Already registered', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'First time', exact: true }).click();
  await expect(page.locator('.entry-intro')).toHaveAttribute('aria-busy', 'false');
}
async function showText(page: Page) {
  await page.locator('.entry-intro-copy').click();
  await expect(page.getByTestId('intro-advance')).toBeVisible();
}
async function advanceTo(page: Page, scene: string) {
  await showText(page);
  await page.getByTestId('intro-advance').click();
  await expect(page.locator('.entry-intro')).toHaveAttribute('data-scene', scene);
  await expect(page.locator('.entry-intro')).toHaveAttribute('aria-busy', 'false');
}

test('desktop story keeps its pacing, language and scene, and hands off directly to registration', async ({
  page,
}, info) => {
  const guard = installPageErrorGuard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const assets: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/entry-intro/v1/')) assets.push(request.url());
  });
  await firstTime(page);
  await expect(page.locator('.entry-intro')).toHaveAttribute('data-format', 'landscape');
  await showText(page);
  await page.screenshot({ path: info.outputPath('desktop-classroom.png') });
  await page.getByTestId('intro-advance').click();
  await expect(page.locator('.entry-intro')).toHaveAttribute('data-scene', 'drowsy');
  await page.getByRole('button', { name: '中文', exact: true }).click();
  await expect(page.locator('.entry-intro')).toHaveAttribute('data-scene', 'drowsy');
  await expect(page.locator('.entry-intro')).toHaveAttribute('data-scene', 'pixel');
  await expect(page.locator('.entry-intro')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.entry-intro-copy')).toContainText('下课了');
  await advanceTo(page, 'exit');
  await advanceTo(page, 'campus');
  await advanceTo(page, 'ground');
  await showText(page);
  await page.screenshot({ path: info.outputPath('desktop-egg.png') });
  await page.getByRole('button', { name: '看看小 T', exact: true }).click();
  await expect(page.locator('.entry-intro-copy')).toContainText('蓝色的小 T 印在蛋壳上');
  // Both the sprite and the primary action use the same guarded transition.
  await page.locator('.entry-intro-egg-hit').click();
  await expect(page.locator('.entry-intro')).toHaveAttribute('data-phase', 'egg-response');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.locator('.entry-intro')).toHaveAttribute('aria-busy', 'true');
  await page.waitForFunction(() => document.querySelector('.entry-intro')?.getAttribute('data-phase') === 'white-hold');
  expect(
    await page.locator('.entry-intro-whiteout').evaluate((n) => getComputedStyle(n).opacity),
  ).toBe('1');
  expect(
    await page.locator('.entry-intro-blackout').evaluate((n) => getComputedStyle(n).opacity),
  ).toBe('0');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForFunction(() => document.querySelector('.entry-intro')?.getAttribute('data-phase') === 'dazed-glimpse');
  await page.waitForFunction(() => document.querySelector('.entry-intro')?.getAttribute('data-phase') === 'second-blink-closing');
  expect(
    await page.locator('.entry-intro-blackout').evaluate((n) => getComputedStyle(n).opacity),
  ).toBe('0');
  await page.waitForFunction(() => document.querySelector('.entry-intro')?.getAttribute('data-phase') === 'second-blink-reopening');
  await expect(page.locator('.entry-intro')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.entry-intro')).toHaveAttribute('data-scene', 'mystery');
  await showText(page);
  await page.screenshot({ path: info.outputPath('desktop-seated-reveal.png') });
  await page.reload();
  await expect(page.locator('.entry-intro')).toHaveAttribute('data-scene', 'mystery');
  await showText(page);
  await page.getByRole('button', { name: 'Meet my companion', exact: true }).click();
  await expect(page.getByLabel(/email|邮箱/i)).toBeVisible();
  await expect(page.locator('.entry-intro')).toHaveCount(0);
  const progressPhase = await page.evaluate(() =>
    (JSON.parse(sessionStorage.getItem('ttown:entry-intro:v1')!) as { phase: string }).phase,
  );
  expect(progressPhase).toBe('registration');
  expect(assets.some((url) => url.includes('-portrait.webp'))).toBe(false);
  guard.assertClean();
});

test('skip and returning-player paths retain the existing auth form, and interrupted transitions stay cancelled', async ({
  page,
}) => {
  const guard = installPageErrorGuard(page);
  await firstTime(page);
  await showText(page);
  await page.getByTestId('intro-advance').click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Already registered', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Already registered', exact: true }).click();
  await expect(page.getByLabel(/email|邮箱/i)).toBeVisible();
  await expect(page.locator('.entry-intro')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('ttown:entry-intro:v1'))).toBeNull();
  // A cancelled animation must not later navigate away from login.
  await page.waitForTimeout(4500);
  await expect(page.getByLabel(/email|邮箱/i)).toBeVisible();
  await page.reload();
  await firstTime(page);
  await page.getByRole('button', { name: 'Skip intro', exact: true }).click();
  await expect(page.getByLabel(/email|邮箱/i)).toBeVisible();
  guard.assertClean();
});

test('a failed artwork request can be retried without leaving the intro', async ({ page }) => {
  let unavailable = true;
  await page.route('**/01-classroom-real-landscape.webp', (route) =>
    unavailable ? route.abort() : route.continue(),
  );
  await page.goto('/ai-town/');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByRole('button', { name: 'Click to Enter', exact: true }).click();
  await page.getByRole('button', { name: 'First time', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('could not load');
  unavailable = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.locator('.entry-intro')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.entry-intro-image')).toHaveJSProperty('naturalWidth', 1672);
});

test('local registration leads to saved companion selection, then naming, then the game', async ({ page, baseURL }, info) => {
  test.skip(process.env.QA_ENTRY_INTRO_ADOPTION !== 'true', 'Run only against the separate local intro QA save.');
  expect(baseURL).toBe(process.env.QA_ENTRY_INTRO_BASE_URL ?? 'http://127.0.0.1:5228');
  const guard = installPageErrorGuard(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await firstTime(page);
  await page.getByRole('button', { name: 'Skip intro', exact: true }).click();
  await page.getByRole('combobox', { name: /University|学校/ }).click();
  await page.getByRole('option', { name: /Tsinghua University|清华大学/ }).click();
  await page.getByLabel(/email|邮箱/i).fill(process.env.QA_ENTRY_INTRO_EMAIL ?? `intro-qa-${Date.now()}@mails.tsinghua.edu.cn`);
  await page.getByRole('button', { name: /Create account|创建账号/ }).click();
  await completeCampusProfileIfNeeded(page);
  await expect(page.getByTestId('intro-companion-selection')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.pet-egg-card')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Choose this companion', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: /^Fox/ }).click();
  await page.screenshot({ path: info.outputPath('registered-companion-selection.png') });
  await page.getByRole('button', { name: 'Choose this companion', exact: true }).click();
  await expect(page.locator('.pet-naming-card')).toBeVisible();
  await expect(page.locator('.pet-naming-card img')).toHaveAttribute('src', /fox/);
  await page.getByLabel('Name', { exact: true }).fill('Pixel Pal');
  await page.screenshot({ path: info.outputPath('registered-companion-naming.png') });
  await page.getByRole('button', { name: 'Meet your companion', exact: true }).click();
  await expect(page.getByTestId('webgame-modal-pet')).toHaveCount(0);
  await expect(page.getByTestId('webgame-map-slot')).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('ttown:entry-intro:v1'))).toBeNull();
  const later = page.getByRole('button', { name: /Continue orientation later|稍后继续报到/ });
  if (await later.isVisible()) await later.click();
  await page.getByTestId('webgame-dock-pet').click();
  await expect(page.getByRole('heading', { name: 'Pixel Pal', exact: true })).toBeVisible();
  await expect(page.locator('.pet-egg-card')).toHaveCount(0);
  guard.assertClean();
});

test.describe('phone compositions', () => {
  test.use({
    viewport: devices['iPhone 13'].viewport,
    userAgent: devices['iPhone 13'].userAgent,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
  });
  test('portrait story uses touch targets, supports rotation and reduced motion', async ({
    page,
  }, info) => {
    const guard = installPageErrorGuard(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await firstTime(page);
    await expect(page.locator('.entry-intro')).toHaveAttribute('data-format', 'portrait');
    await expect(page.locator('.entry-intro-image')).toHaveAttribute('src', /real-portrait.webp/);
    await page.screenshot({ path: info.outputPath('phone-classroom.png') });
    await advanceTo(page, 'pixel');
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator('.entry-intro')).toHaveAttribute('data-format', 'portrait');
    await expect(page.locator('.entry-intro')).toHaveAttribute('data-scene', 'pixel');
    await page.setViewportSize({ width: 390, height: 844 });
    await advanceTo(page, 'exit');
    await advanceTo(page, 'campus');
    await advanceTo(page, 'ground');
    await page.screenshot({ path: info.outputPath('phone-egg.png') });
    const egg = (await page.locator('.entry-intro-egg-hit').boundingBox())!;
    const action = (await page.getByTestId('intro-advance').boundingBox())!;
    expect(egg.width).toBeGreaterThanOrEqual(44);
    expect(egg.height).toBeGreaterThanOrEqual(44);
    expect(action.height).toBeGreaterThanOrEqual(44);
    expect(egg.y + egg.height).toBeLessThan(action.y);
    await advanceTo(page, 'mystery');
    expect(
      await page.locator('.entry-intro-whiteout').evaluate((n) => getComputedStyle(n).opacity),
    ).toBe('0');
    await page.getByRole('button', { name: '中文', exact: true }).click();
    await expect(page.locator('.entry-intro')).toHaveAttribute('data-scene', 'mystery');
    await expect(page.locator('.entry-intro-copy')).toContainText('草地上');
    await page.screenshot({ path: info.outputPath('phone-seated-reveal.png') });
    await expectNoSeriousOrCriticalAxeViolations(page, '.entry-intro');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.getByRole('button', { name: '遇见我的伙伴', exact: true }).click();
    await expect(page.getByLabel(/email|邮箱/i)).toBeVisible();
    guard.assertClean();
  });
});
