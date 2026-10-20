import { expect, Page, test } from '@playwright/test';
import {
  closeModal,
  enterTtown,
  installPageErrorGuard,
  openDockPanel,
  saveQaScreenshot,
} from './qa-helpers';

const studentMessage = '你好，我想让学校增加晚间自习空间，尤其是考试周。';
const topicPattern = /晚间|自习|空间|考试|学习|study|room/i;

test('student NPC chat can become a published issue', async ({ page }) => {
  test.setTimeout(600_000);
  const guard = installPageErrorGuard(page);

  await enterTtown(page);
  await openDockPanel(page, 'webgame-dock-contacts', 'webgame-modal-contacts');

  await page
    .getByRole('button', { name: /President|校长/ })
    .first()
    .click();
  await startFreshNpcChat(page);

  const npcMessages = page.locator('[data-testid="webgame-contact-message"][data-author="npc"]');
  const studentMessages = page.locator(
    '[data-testid="webgame-contact-message"][data-author="student"]',
  );
  const initialNpcMessageCount = await npcMessages.count();
  const initialStudentMessageCount = await studentMessages.count();
  await page.getByTestId('webgame-contact-message-input').fill(studentMessage);
  await page.getByTestId('webgame-contact-send').click();

  await waitForNewStudentMessage(studentMessages, initialStudentMessageCount);
  await waitForNewNpcReplyWithOneVisibleRetry(page, npcMessages, initialNpcMessageCount);

  await page.getByTestId('webgame-contact-end').click();
  await expect(page.getByTestId('webgame-contact-draft-issue')).toBeVisible({ timeout: 30_000 });
  await draftIssueWithOneVisibleRetry(page, guard);
  const titleInput = page.getByTestId('webgame-issue-title-input');
  const descriptionInput = page.getByTestId('webgame-issue-description-input');
  await expect(titleInput).toBeVisible();
  await expect(descriptionInput).toBeVisible();
  await expect(titleInput).not.toHaveValue('');
  await expect(descriptionInput).not.toHaveValue('');
  const draftTitle = await titleInput.inputValue();
  const draftDescription = await descriptionInput.inputValue();
  expect(`${draftTitle}\n${draftDescription}`).toMatch(topicPattern);

  await page.getByTestId('webgame-issue-publish').click();

  await expect(page.getByTestId('webgame-issue-publish')).toHaveCount(0, { timeout: 30_000 });
  await expect(
    page
      .getByTestId('webgame-modal-issues')
      .getByRole('button')
      .filter({ hasText: draftTitle })
      .first(),
  ).toBeVisible({
    timeout: 30_000,
  });
  await saveQaScreenshot(page, 'core-loop-chat-issue');
  await closeModal(page);
  guard.assertClean();
});

async function startFreshNpcChat(page: Page) {
  const composer = page.getByTestId('webgame-contact-message-input');
  const start = page.getByTestId('webgame-contact-start');
  const contactReady = composer.or(start);
  await expect(contactReady).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('webgame-contact-session-loading')).toHaveCount(0);

  if (await composer.isVisible()) {
    await page.getByTestId('webgame-contact-end').click();
    const backToProfile = page.getByTestId('webgame-contact-back-profile');
    await expect(backToProfile).toBeVisible({ timeout: 30_000 });
    await backToProfile.click();
  }

  await expect(start).toBeVisible({ timeout: 15_000 });
  await expect(start).toBeEnabled();
  await start.click();

  const interaction = page.getByTestId('webgame-npc-interaction');
  await expect(interaction).toBeVisible({ timeout: 15_000 });
  await expect(interaction).toContainText(/walking to|正在走向/);
  await waitForNpcComposerOrFailure(page, composer, interaction);
}

async function draftIssueWithOneVisibleRetry(
  page: Page,
  guard: ReturnType<typeof installPageErrorGuard>,
) {
  const draftButton = page.getByTestId('webgame-contact-draft-issue');
  const draftError = page.getByTestId('webgame-contact-draft-error');
  const issuesModal = page.getByTestId('webgame-modal-issues');

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    await draftButton.click();
    await expect(draftError).toHaveCount(0, { timeout: 5_000 });
    const outcome = await Promise.race([
      issuesModal.waitFor({ state: 'visible', timeout: 130_000 }).then(() => 'completed' as const),
      draftError.waitFor({ state: 'visible', timeout: 130_000 }).then(() => 'failed' as const),
    ]);
    if (outcome === 'completed') {
      return;
    }
    const visibleError = ((await draftError.textContent()) ?? '').trim();
    expect(visibleError).not.toMatch(/\[CONVEX|Request ID|campusIssueDrafts|Server Error/i);
    const expectedErrors = guard.consumeExpectedErrors(
      /^(?![\s\S]*(?:TypeError|Unhandled|React (?:error|crash)))(?=[\s\S]*(?:campusIssueDrafts:draftIssueFromConversation|T-Town:npc-issue-draft))(?=[\s\S]*\b(?:ai_invalid_response|ai_timeout|ai_unavailable)\b)[\s\S]+$/i,
    );
    expect(expectedErrors.length).toBeGreaterThan(0);
    expect(expectedErrors).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/TypeError|Unhandled|React (?:error|crash)/i)]),
    );
    if (attempt === 2) {
      throw new Error(`Issue draft failed after a visible retry: ${visibleError}`);
    }
  }
}

async function waitForNpcComposerOrFailure(
  page: Page,
  composer: ReturnType<Page['getByTestId']>,
  interaction: ReturnType<Page['getByTestId']>,
) {
  const approachFailure = interaction.getByRole('button', { name: /Retry|重试/ });
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const outcome = await Promise.race([
      composer.waitFor({ state: 'visible', timeout: 180_000 }).then(() => 'completed' as const),
      approachFailure.waitFor({ state: 'visible', timeout: 180_000 }).then(() => 'failed' as const),
    ]);
    if (outcome === 'completed') {
      await expect(composer).toBeVisible();
      await expect(page.getByTestId('webgame-npc-interaction')).toHaveCount(0);
      return;
    }
    if (attempt === 2) {
      throw new Error(
        `NPC approach failed after a visible retry: ${((await interaction.textContent()) ?? '').trim()}`,
      );
    }
    await approachFailure.click();
    await expect(approachFailure).toBeHidden({ timeout: 5_000 });
  }
}

async function waitForNewNpcReply(npcMessages: ReturnType<Page['locator']>, initialCount: number) {
  await expect
    .poll(
      async () => {
        const count = await npcMessages.count();
        if (count <= initialCount) {
          return '';
        }
        return ((await npcMessages.nth(count - 1).textContent()) ?? '').trim();
      },
      { timeout: 180_000 },
    )
    .not.toBe('');
  const count = await npcMessages.count();
  return ((await npcMessages.nth(count - 1).textContent()) ?? '').trim();
}

async function waitForNewNpcReplyWithOneVisibleRetry(
  page: Page,
  npcMessages: ReturnType<Page['locator']>,
  initialCount: number,
) {
  const nextNpcMessage = npcMessages.nth(initialCount);
  const sendError = page.getByTestId('webgame-contact-send-error');
  const sendButton = page.getByTestId('webgame-contact-send');

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    await expect(nextNpcMessage.or(sendError)).toBeVisible({ timeout: 180_000 });
    if (await nextNpcMessage.isVisible()) {
      return await waitForNewNpcReply(npcMessages, initialCount);
    }

    const visibleError = ((await sendError.textContent()) ?? '').trim();
    expect(visibleError).not.toMatch(/\[CONVEX|Request ID|campusNpcChats|Server Error/i);
    if (attempt === 2) {
      throw new Error(`NPC reply failed after a visible retry: ${visibleError}`);
    }
    await expect(sendButton).toBeEnabled();
    await sendButton.click();
    await expect(sendError).toBeHidden({ timeout: 5_000 });
  }
}

async function waitForNewStudentMessage(
  studentMessages: ReturnType<Page['locator']>,
  initialCount: number,
) {
  await expect
    .poll(
      async () => {
        const count = await studentMessages.count();
        if (count <= initialCount) {
          return '';
        }
        return ((await studentMessages.nth(count - 1).textContent()) ?? '').trim();
      },
      { timeout: 30_000 },
    )
    .toContain(studentMessage);
}
