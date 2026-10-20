import { test, expect } from '@playwright/test';
import { waitlistTranslations } from '../../src/i18n/waitlist';
import { resources } from '../../src/i18n/resources';
for (const locale of ['zh', 'en'] as const) {
  for (const width of [390, 1280]) {
    test(`${locale} ${width}: submit, edit during closed intake, withdraw and account controls`, async ({
      page,
    }) => {
      const copy = waitlistTranslations[locale];
      const entry = resources[locale].translation.entry;
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/ai-town/tests/browser/fixtures/waitlist.html?lang=${locale}`);
      await expect(page.getByLabel(copy.email)).toHaveAttribute('readonly', '');
      await page.getByLabel(copy.school, { exact: true }).fill('Example university');
      await page.getByLabel(entry.betaFeatures.npc_chat, { exact: true }).check();
      await page.getByLabel(entry.betaFeatures.other, { exact: true }).check();
      await page.getByLabel(copy.other, { exact: true }).fill('Reading group');
      await page.getByLabel(copy.consent, { exact: false }).check();
      await page.screenshot({
        path: `/tmp/ttown-waitlist-20260921/${locale}-${width}-form.png`,
        fullPage: true,
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.getByRole('button', { name: copy.submit, exact: true }).click();
      await expect(page.getByRole('heading', { name: copy.received, exact: true })).toBeVisible();
      await expect(page.getByText(copy.groupHint)).toBeVisible();
      const downloaded = page.waitForEvent('download');
      await page.getByRole('button', { name: entry.betaGroupDownload, exact: true }).click();
      expect((await downloaded).suggestedFilename()).toBe('T-Town-WeChat-QR.png');
      await page.getByRole('button', { name: 'Close intake fixture' }).click();
      await page.getByRole('button', { name: copy.edit, exact: true }).click();
      await expect(page.getByLabel(copy.school, { exact: true })).toHaveValue('Example university');
      await page.getByLabel(copy.motivation).fill('Try conversations');
      await page.getByLabel(copy.consent, { exact: false }).check();
      await page.getByRole('button', { name: copy.save, exact: true }).click();
      page.once('dialog', (dialog) => dialog.accept());
      await page.getByRole('button', { name: copy.withdraw, exact: true }).click();
      await expect(page.getByRole('heading', { name: copy.withdrawn, exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: copy.resubmit })).toHaveCount(0);
      page.once('dialog', (dialog) => dialog.dismiss());
      await page.getByRole('button', { name: copy.delete, exact: true }).click();
      await expect(page.getByTestId('result')).toHaveText('');
      await page.getByRole('button', { name: copy.signOut, exact: true }).click();
      await expect(page.getByTestId('result')).toHaveText('signed out');
    });
  }
  test(`${locale}: known school, legacy and expired QR`, async ({ page }) => {
    const copy = waitlistTranslations[locale];
    const entry = resources[locale].translation.entry;
    await page.goto(`/ai-town/tests/browser/fixtures/waitlist.html?lang=${locale}&pku=1`);
    await expect(page.getByLabel(copy.school, { exact: true })).toHaveAttribute('readonly', '');
    await page.goto(
      `/ai-town/tests/browser/fixtures/waitlist.html?lang=${locale}&legacy=1&expired=1`,
    );
    await expect(page.getByText(copy.missing, { exact: false }).first()).toBeVisible();
    await expect(page.getByRole('img', { name: entry.betaGroupQrAlt })).toHaveCount(0);
    await page.getByRole('button', { name: copy.edit, exact: true }).click();
    await expect(page.getByLabel(copy.school, { exact: true })).toBeEditable();
    await page.goto(`/ai-town/tests/browser/fixtures/waitlist.html?lang=${locale}&closed=1`);
    await expect(page.getByRole('heading', { name: copy.closed, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: copy.submit, exact: true })).toHaveCount(0);
  });
}

for (const email of ['fixture@stu.pku.edu.cn', 'fixture@example.edu.cn', 'fixture@gmail.com']) {
  test(`entry routes ${email} to waitlist, never a town profile`, async ({ page }) => {
    const entry = resources.en.translation.entry;
    await page.goto('/ai-town/tests/browser/fixtures/waitlist-entry.html?lang=en');
    await page.getByRole('button', { name: entry.invitedEntry, exact: true }).click();
    await page.getByRole('button', { name: entry.register, exact: true }).click();
    await page.getByRole('textbox', { name: entry.email, exact: true }).fill(email);
    await page.getByRole('button', { name: entry.createAccount, exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Candidate route, no game access' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: resources.en.translation.profile.title, exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText('Entered town', { exact: true })).toHaveCount(0);
  });
}
