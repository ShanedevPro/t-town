import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { expectMinimumTouchTarget } from './qa-helpers';

test.beforeAll(() => mkdirSync('qa-reports/task2-layout', { recursive: true }));
type CameraBounds = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  worldWidth: number;
  worldHeight: number;
  scale: number;
};
const cameraBounds = async (page: Page) =>
  JSON.parse((await page.getByTestId('camera-bounds').textContent()) || '{}') as CameraBounds;

async function expectCoveredMap(page: Page) {
  await expect(async () => {
    const bounds = await cameraBounds(page);
    expect(bounds.left).toBeGreaterThanOrEqual(-1);
    expect(bounds.top).toBeGreaterThanOrEqual(-1);
    expect(bounds.right).toBeLessThanOrEqual(bounds.worldWidth + 1);
    expect(bounds.bottom).toBeLessThanOrEqual(bounds.worldHeight + 1);
  }).toPass({ timeout: 5000 });
}

for (const viewport of [
  { width: 2560, height: 1440 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`map and dock fit ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/ai-town/tests/browser/fixtures/browser-layout.html?ui=true');
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.getByTestId('camera-bounds')).not.toBeEmpty();
    await page.screenshot({
      path: `qa-reports/task2-layout/${process.env.LAYOUT_PHASE ?? 'after'}-${testInfo.project.name}-${viewport.width}.png`,
    });
    await expectCoveredMap(page);
    await page.getByRole('button', { name: 'Locate Goldie' }).click();
    await expectCoveredMap(page);
    await page.locator('canvas').hover();
    await page.mouse.wheel(0, 10000);
    await expectCoveredMap(page);
    await page.goto('/ai-town/tests/browser/fixtures/browser-layout.html?ui=true&largeText');
    await expect(page.locator('canvas')).toBeVisible();
    const layout = await page.locator('.webgame-bottom-dock').evaluate((dock) => {
      const r = dock.getBoundingClientRect();
      const map = document.querySelector('[data-testid="fixture-map"]')!.getBoundingClientRect();
      return {
        dock: { top: r.top, bottom: r.bottom },
        mapBottom: map.bottom,
        labels: [...dock.querySelectorAll('.webgame-dock-label')].map((l) => {
          const b = l.getBoundingClientRect();
          return { text: l.textContent, top: b.top, bottom: b.bottom };
        }),
      };
    });
    await testInfo.attach('layout', {
      body: JSON.stringify(layout),
      contentType: 'application/json',
    });
    await page.screenshot({
      path: `qa-reports/task2-layout/${process.env.LAYOUT_PHASE ?? 'after'}-${testInfo.project.name}-${viewport.width}-large-text.png`,
    });
    for (const label of layout.labels)
      expect.soft(label.bottom, label.text ?? '').toBeLessThanOrEqual(layout.dock.bottom - 1);
    expect(layout.mapBottom).toBeLessThanOrEqual(layout.dock.top + 1);
    await expectMinimumTouchTarget(page.locator('.webgame-dock-button'));
    for (const action of ['contacts', 'socialSquare']) {
      const ids = { socialSquare: 'social-square', campusOverview: 'campus-overview' } as Record<
        string,
        string
      >;
      await page.getByTestId(`webgame-dock-${ids[action] ?? action}`).click();
      await expect(page.getByTestId('dock-action')).toHaveText(action);
    }
    // Resizing must shrink the reserved dock space again, not leave a stale large-text gap.
    await page.setViewportSize({ width: 1280, height: 900 });
    await expectCoveredMap(page);
    await expect(async () => {
      const resized = await page.getByTestId('fixture-map').boundingBox();
      const dock = await page.locator('.webgame-bottom-dock').boundingBox();
      expect(resized && dock && Math.abs(resized.y + resized.height - dock.y)).toBeLessThanOrEqual(
        1,
      );
    }).toPass({ timeout: 5000 });
    expect(errors).toEqual([]);
  });
}

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`player intro, locate and resize cover the map with motion ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/ai-town/tests/browser/fixtures/browser-layout.html?player&lang=zh');
    await expect(page.locator('canvas')).toBeVisible();
    await expectCoveredMap(page);
    await expect.poll(async () => (await cameraBounds(page)).scale).toBeCloseTo(1.5);
    await page.getByRole('button', { name: 'Locate Goldie' }).click();
    await expectCoveredMap(page);
    await expect.poll(async () => (await cameraBounds(page)).scale).toBeCloseTo(1.5);
    // Cover scale above the normal 3x maximum must not be clamped back to blue borders.
    await page.setViewportSize({ width: 5120, height: 1440 });
    await expectCoveredMap(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectCoveredMap(page);
  });
}

for (const [language, intent] of [
  ['en', 'yes'],
  ['zh', 'unsure'],
] as const) {
  test(`new application ${language}: ${intent}, optional fields and validation`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      `/ai-town/tests/browser/fixtures/browser-layout.html?screen=application&lang=${language}`,
    );
    const form = page.locator('form');
    await expect(form).toBeVisible();
    await expect(page.locator('input[type="email"]')).toHaveAttribute('readonly', '');
    await expect(page.locator('input[type="radio"]:checked')).toHaveCount(0);
    await expect(
      page.getByRole('radio', { name: language === 'en' ? 'Yes' : '可以', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('radio', {
        name: language === 'en' ? 'Not sure yet' : '暂不确定',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(language === 'en' ? /It will not be displayed publicly/ : /不会公开展示/),
    ).toBeVisible();
    expect(await form.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
      true,
    );
    await expect(page.locator('textarea')).not.toHaveAttribute('required');
    await expect(page.getByLabel(/How did you hear|你从哪里/)).toBeVisible();
    await expect(page.getByLabel(/WeChat ID \(required\)|微信号（必填）/)).toHaveAttribute(
      'required',
      '',
    );
    await page.locator('input[type="checkbox"]').first().check();
    await page.locator('input[type="checkbox"]').last().check();
    await page.getByTestId('entry-beta-submit').click();
    await expect(page.getByTestId('application-payload')).toBeEmpty();
    await page.locator(`input[type="radio"][value="${intent}"]`).check();
    await page.getByLabel(/WeChat ID \(required\)|微信号（必填）/).fill('qa_fixture_wechat');
    if (intent === 'unsure') {
      await page.locator('textarea').fill('想体验校园议题。');
    }
    await page.screenshot({
      path: `qa-reports/task2-layout/application-${testInfo.project.name}-${language}.png`,
      fullPage: true,
    });
    await page.getByTestId('entry-beta-submit').click();
    await expect(page.getByText('fixture-receipt', { exact: false })).toBeVisible();
    const payload = JSON.parse(
      (await page.getByTestId('application-payload').textContent()) || '{}',
    ) as Record<string, unknown>;
    expect(payload.participationIntent).toBe(intent);
    expect(payload.wechatId).toBe('qa_fixture_wechat');
    expect(payload.motivation).toBe(intent === 'yes' ? '' : '想体验校园议题。');
    expect(payload.privacyConsentVersion).toBe('beta-2026-09-16');
    await expect(form).toHaveCount(0);
  });
}

const qrPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1sAAAAASUVORK5CYII=',
  'base64',
);
for (const language of ['en', 'zh'] as const) {
  test(`application Other answers and QR download (${language})`, async ({ page }) => {
    await page.setViewportSize({ width: language === 'zh' ? 390 : 1280, height: 844 });
    await page.route('**/qa-group-qr.png', (route) =>
      route.fulfill({ contentType: 'image/png', body: qrPng }),
    );
    await page.goto(
      `/ai-town/tests/browser/fixtures/browser-layout.html?screen=application&lang=${language}`,
    );
    await page.getByLabel(/WeChat ID \(required\)|微信号（必填）/).fill('student_contact');
    await page
      .getByRole('checkbox', { name: language === 'zh' ? '其他' : 'Other', exact: true })
      .check();
    await page.getByLabel(/Other features|其他想体验/).fill('More student events');
    await page.getByLabel(/How did you hear|你从哪里/).selectOption('other');
    await page.getByLabel(/Other discovery source|其他了解渠道/).fill('A campus poster');
    await page.locator('input[type="radio"][value="unsure"]').check();
    await page.locator('input[type="checkbox"]').last().check();
    await page.getByTestId('entry-beta-submit').click();
    await expect(page.getByText('fixture-receipt', { exact: false })).toBeVisible();
    const payload = JSON.parse((await page.getByTestId('application-payload').textContent())!);
    expect(payload).toMatchObject({
      featureInterests: ['other'],
      featureInterestOther: 'More student events',
      discoverySource: 'other',
      discoverySourceOther: 'A campus poster',
    });
    await expect(page.getByAltText(/group QR code|微信群二维码|交流群二维码/)).toBeVisible();
    const downloadEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download group QR code|下载群二维码/ }).click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe('T-Town-WeChat-QR.png');
    expect(await download.failure()).toBeNull();
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks)).toEqual(qrPng);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({
      path: `qa-reports/task2-layout/group-${language}.png`,
      fullPage: true,
    });
  });
}
for (const mode of ['noQr', 'expiredQr', 'failedDownload']) {
  test(`application QR fallback ${mode}`, async ({ page }) => {
    await page.route('**/qa-group-qr.png', (route) =>
      route.fulfill({ status: 503, body: 'Unavailable' }),
    );
    await page.goto(
      `/ai-town/tests/browser/fixtures/browser-layout.html?screen=application&lang=en&${mode}`,
    );
    await page.getByLabel('WeChat ID (required)').fill('student_contact');
    await page.getByRole('checkbox', { name: 'AI character chat', exact: true }).check();
    await page.locator('input[type="radio"][value="yes"]').check();
    await page.locator('input[type="checkbox"]').last().check();
    await page.getByTestId('entry-beta-submit').click();
    await expect(page.getByText('fixture-receipt', { exact: false })).toBeVisible();
    if (mode === 'failedDownload') {
      await page.getByRole('button', { name: 'Download group QR code' }).click();
      await expect(page.getByRole('status')).toContainText('Download failed');
      await expect(page.getByRole('link', { name: 'Open original QR image' })).toBeVisible();
    } else {
      await expect(page.getByText(/unavailable or expired/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Download group QR code' })).toHaveCount(0);
    }
  });
}
test('game menu omits admin entry', async ({ page }) => {
  await page.goto('/ai-town/tests/browser/fixtures/browser-layout.html?screen=menu&lang=en');
  await expect(page.getByTestId('webgame-modal-menu')).toBeVisible();
  await expect(page.locator('a[href="/ai-town/admin"]')).toHaveCount(0);
  await expect(page.getByTestId('webgame-menu-settings')).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  for (const language of ['en', 'zh'] as const) {
    test(`application paper contrast ${colorScheme} ${language}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: language === 'zh' ? 390 : 1280, height: 844 });
      await page.goto(
        `/ai-town/tests/browser/fixtures/browser-layout.html?screen=application&lang=${language}&noQr`,
      );
      const ink = 'rgb(36, 20, 13)';
      await expect(page.locator('form h1')).toHaveCSS('color', ink);
      for (const element of await page
        .locator('form label, form legend, form textarea, form select')
        .all()) {
        await expect(element).toHaveCSS('color', ink);
      }
      await expect(page.getByTestId('entry-beta-submit')).toHaveCSS('color', 'rgb(255, 255, 255)');
      await page.screenshot({
        path: `qa-reports/task2-layout/contrast-${colorScheme}-${language}.png`,
        fullPage: true,
      });
      await page.getByLabel(/WeChat ID \(required\)|微信号（必填）/).fill('fixture_contact');
      await page.locator('input[type="checkbox"]').first().check();
      await page.locator('input[type="radio"][value="unsure"]').check();
      await page.locator('input[type="checkbox"]').last().check();
      await page.getByTestId('entry-beta-submit').click();
      await expect(page.locator('h1')).toHaveCSS('color', ink);
      await expect(page.locator('h2')).toHaveCSS('color', ink);
    });
  }
}
