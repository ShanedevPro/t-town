import AxeBuilder from '@axe-core/playwright';
import { expect, Locator, Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

export function installPageErrorGuard(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.stack || error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });

  return {
    errors,
    consumeExpectedErrors(pattern: RegExp) {
      const consumed: string[] = [];
      for (let index = errors.length - 1; index >= 0; index -= 1) {
        pattern.lastIndex = 0;
        if (pattern.test(errors[index])) {
          consumed.unshift(...errors.splice(index, 1));
        }
      }
      return consumed;
    },
    assertClean() {
      const actionableErrors = errors.filter(
        (error) =>
          !(
            process.env.QA_ALLOW_TRANSIENT_CONVEX_PROXY_ERROR === 'true' &&
            isTransientConvexProxyError(error)
          ),
      );
      expect(actionableErrors, actionableErrors.join('\n\n')).toEqual([]);
    },
  };
}

function isTransientConvexProxyError(error: string) {
  return /^WebSocket connection to 'wss:\/\/[^']+\.convex\.cloud\/api\/[^']+\/sync' failed: Establishing a tunnel via proxy server failed\.$/.test(
    error,
  );
}

export function trackRequestedUrls(page: Page) {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
}

export async function installQaStorageOriginBridge(page: Page) {
  const internalOrigin = process.env.QA_CONVEX_INTERNAL_STORAGE_ORIGIN?.trim();
  const browserOrigin = process.env.QA_CONVEX_URL?.trim();
  if (!internalOrigin || !browserOrigin) return;

  const internal = new URL(internalOrigin);
  const browser = new URL(browserOrigin);
  await page.route(`${internal.origin}/api/storage/**`, async (route) => {
    const requested = new URL(route.request().url());
    const rewritten = new URL(`${requested.pathname}${requested.search}`, browser);
    const response = await route.fetch({ url: rewritten.toString() });
    await route.fulfill({ response });
  });
}

export async function enterTtown(page: Page) {
  await page.goto('/ai-town');
  const entryButton = page.getByRole('button', {
    name: /Click to Enter|点击进入/,
  });
  const accountEntryButton = page.getByRole('button', {
    name: /Sign in \/ Register|登录 \/ 注册/,
  });
  await expect(entryButton.or(accountEntryButton)).toBeVisible();
  if (await accountEntryButton.isVisible()) {
    await accountEntryButton.click();
  } else {
    await entryButton.click();
  }
  const registerChoice = page.getByRole('button', { name: /^(First time|第一次来)$/ });
  const publicShell = page.getByTestId('visitor-world-shell');
  await expect(registerChoice.or(publicShell)).toBeVisible({ timeout: 60_000 });
  if (await publicShell.isVisible()) {
    await publicShell.getByTestId('visitor-dock-social-square').click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Sign in \/ Register|登录 \/ 注册/ })
      .click();
  }
  await registerChoice.click();
  await page.getByRole('button', { name: /^(Skip intro|跳过片头)$/ }).click();
  const school = page.getByRole('combobox', { name: /University|学校/ });
  if (await school.isVisible()) {
    await school.click();
    await page.getByRole('option', { name: /Tsinghua University|清华大学/ }).click();
  }
  await page.getByRole('button', { name: /Create account|创建账号/ }).click();
  await completeCampusProfileIfNeeded(page);
  await expect(page.getByTestId('webgame-map-slot')).toBeVisible({ timeout: 60_000 });
}

export async function completeCampusProfileIfNeeded(page: Page) {
  const profileSubmit = page.getByTestId('entry-profile-submit');
  const mapSlot = page.getByTestId('webgame-map-slot');
  await expect(profileSubmit.or(mapSlot)).toBeVisible({ timeout: 60_000 });
  if (!(await profileSubmit.isVisible())) {
    return;
  }

  await page.getByLabel(/Nickname|昵称/).fill('Campus QA Student');
  const department = page.getByLabel(/current academic unit|院系/i);
  await department.fill('computer science');
  await department.press('ArrowDown');
  await department.press('Enter');
  const avatar = page.locator('button[data-appearance-id="student-mint-sweatshirt"]');
  await avatar.click();
  await expect(avatar).toHaveAttribute('aria-pressed', 'true');
  await profileSubmit.click();
}

export async function openDockPanel(page: Page, dockTestId: string, modalTestId: string) {
  await expect(page.getByTestId(dockTestId)).toBeVisible({ timeout: 15_000 });
  await page.getByTestId(dockTestId).click();
  await expect(page.getByTestId(modalTestId)).toBeVisible();
}

export async function closeModal(page: Page) {
  await page.getByTestId('webgame-modal-close').last().click();
  await expect(page.getByTestId('webgame-map-slot')).toBeVisible();
}

// Current quest/status lives in Goldie's resumable orientation, not the retired quest card.
export async function expectGoldieOrientation(page: Page) {
  await page.getByTestId('webgame-menu-button').click();
  await page.getByTestId('webgame-menu-help').click();
  await expect(page.getByTestId('goldie-library')).toBeVisible();
  await page.getByRole('button', { name: /^(Continue orientation|继续报到)$/ }).click();
  const bubble = page.getByTestId('goldie-bubble');
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText(/[1-6]\/6/);
  await expect(bubble.getByTestId('goldie-next')).toBeEnabled();
  const step = await bubble.getAttribute('data-step');
  expect(step).toMatch(/^(welcome|locate)$/);
  await bubble.getByRole('button', { name: /Continue orientation later|稍后继续报到/ }).click();
  await expect(bubble).toHaveCount(0);
  const invitation = page.getByTestId('goldie-resume');
  await expect(invitation).toContainText('1/6');
  await invitation.click();
  await expect(bubble).toHaveAttribute('data-step', step!);
  await bubble.getByRole('button', { name: /Continue orientation later|稍后继续报到/ }).click();
  await expect(bubble).toHaveCount(0);
}

export async function openGoldieGameplayHelp(page: Page) {
  await page.getByTestId('webgame-menu-button').click();
  await page.getByTestId('webgame-menu-help').click();
  const modal = page.getByTestId('goldie-help-modal');
  await expect(page.getByTestId('goldie-library')).toBeVisible();
  await modal.getByRole('button', { name: /Gameplay help|查看玩法帮助/ }).click();
  await expect(
    modal.getByRole('heading', { name: /What would you like to learn|想了解哪一部分/ }),
  ).toBeVisible();
  await expect(modal.locator('details')).toHaveCount(6);
  const npcChapter = modal.locator('details').filter({
    has: page.locator('summary').filter({ hasText: /^(Talk to an NPC|和 NPC 聊想法)$/ }),
  });
  await npcChapter.locator('summary').click();
  await expect(npcChapter).toHaveAttribute('open', '');
  await expect(
    npcChapter.locator('p').filter({ hasText: /Chatting is optional|现在不聊天也能继续/ }),
  ).toBeVisible();
}

export async function openCampusBlackboard(page: Page) {
  const canvas = page.getByTestId('webgame-map-slot').locator('canvas');
  const box = await page.locator('.webgame-map-canvas').boundingBox();
  expect(box).not.toBeNull();
  // The canvas backing element extends below the visible map into the reserved dock.
  // Keep pointer input in the visible map, away from the floating Goldie invitation.
  await page.mouse.move(box!.x + box!.width * 0.25, box!.y + box!.height * 0.25);
  await page.mouse.wheel(0, 3000);
  // Wheel zoom and drag deceleration advance on Pixi animation frames.
  await page.waitForTimeout(500);
  const readPoint = () =>
    canvas.evaluate((element) => {
      type Display = {
        name?: string;
        children?: Display[];
        getBounds: () => { x: number; y: number; width: number; height: number };
      };
      type Fiber = {
        return?: Fiber;
        stateNode?: { app?: { stage: Display; screen: { width: number; height: number } } };
      };
      const key = Object.keys(element).find((key) => key.startsWith('__reactFiber'));
      let fiber = key ? (element as unknown as Record<string, Fiber>)[key] : undefined;
      while (fiber && !fiber.stateNode?.app) fiber = fiber.return;
      const app = fiber?.stateNode?.app;
      if (!app) return null;
      const stack = [app.stage];
      while (stack.length) {
        const item = stack.pop()!;
        if (item.name === 'sponsor-board') {
          const bounds = item.getBounds();
          const rect = element.getBoundingClientRect();
          return {
            x: rect.x + ((bounds.x + bounds.width / 2) * rect.width) / app.screen.width,
            y: rect.y + ((bounds.y + bounds.height / 2) * rect.height) / app.screen.height,
          };
        }
        stack.push(...(item.children ?? []));
      }
      return null;
    });
  await expect.poll(readPoint).not.toBeNull();
  // The northeast board may be outside the current camera after locating a player.
  for (let attempt = 0; attempt < 4; attempt++) {
    const point = (await readPoint())!;
    if (
      point.x > box!.x + 12 &&
      point.x < box!.x + box!.width - 12 &&
      point.y > box!.y + 12 &&
      point.y < box!.y + box!.height - 12
    )
      break;
    const dx = Math.max(
      -box!.width / 3,
      Math.min(box!.width / 3, box!.x + box!.width / 2 - point.x),
    );
    const dy = Math.max(
      -box!.height / 3,
      Math.min(box!.height / 3, box!.y + box!.height / 2 - point.y),
    );
    const x = box!.x + box!.width * (dx < 0 ? 0.75 : 0.25);
    const y = box!.y + box!.height * (dy < 0 ? 0.6 : 0.25);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(500);
  }
  await expect(async () => {
    const point = (await readPoint())!;
    expect(point.x).toBeGreaterThan(box!.x);
    expect(point.x).toBeLessThan(box!.x + box!.width);
    expect(point.y).toBeGreaterThan(box!.y);
    expect(point.y).toBeLessThan(box!.y + box!.height);
    await page.mouse.click(point.x, point.y);
    await expect(page.getByTestId('webgame-modal-sponsors')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
}

export async function saveQaScreenshot(page: Page, name: string) {
  const dir = join(process.cwd(), 'qa-reports', 'rc-screenshots');
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `${name}.png`), fullPage: true });
}

export async function expectNoSevereOverflow(page: Page) {
  const offenders = await page.evaluate(() => {
    const viewportWidth = document.documentElement.clientWidth;
    const isInsideHorizontalScroller = (element: HTMLElement) => {
      let ancestor = element.parentElement;
      while (ancestor && ancestor !== document.body) {
        const overflowX = window.getComputedStyle(ancestor).overflowX;
        if (
          (overflowX === 'auto' || overflowX === 'scroll') &&
          ancestor.scrollWidth > ancestor.clientWidth + 4
        ) {
          return true;
        }
        ancestor = ancestor.parentElement;
      }
      return false;
    };
    return Array.from(
      document.querySelectorAll<HTMLElement>(
        'button, input, textarea, select, [data-testid^="webgame-modal"]',
      ),
    )
      .filter((element) => !isInsideHorizontalScroller(element))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName,
          text: element.textContent?.trim().slice(0, 80),
          left: rect.left,
          right: rect.right,
        };
      })
      .filter((item) => item.left < -4 || item.right > viewportWidth + 4);
  });

  expect(offenders, JSON.stringify(offenders, null, 2)).toEqual([]);
}

export async function setUiPolishMode(page: Page, enabled: boolean) {
  await page.evaluate((nextEnabled) => {
    document.documentElement.dataset.ttownUiV2 = nextEnabled ? 'true' : 'false';
  }, enabled);
  await expect(page.locator('html')).toHaveAttribute(
    'data-ttown-ui-v2',
    enabled ? 'true' : 'false',
  );
}

export async function expectMinimumTouchTarget(locator: Locator, minimumSize = 44) {
  const undersizedTargets = await locator.evaluateAll(
    (elements, minimum) =>
      elements
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          const style = window.getComputedStyle(element);
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== 'none' &&
            style.visibility !== 'hidden'
          );
        })
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            testId: element.getAttribute('data-testid'),
            label:
              element.getAttribute('aria-label') ??
              element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 80) ??
              element.tagName,
            width: Math.round(rect.width * 10) / 10,
            height: Math.round(rect.height * 10) / 10,
          };
        })
        .filter((target) => target.width < minimum || target.height < minimum),
    minimumSize,
  );

  expect(
    undersizedTargets,
    `Interactive targets must be at least ${minimumSize}px:\n${JSON.stringify(
      undersizedTargets,
      null,
      2,
    )}`,
  ).toEqual([]);
}

export async function expectDockReservedMapSpace(page: Page) {
  // ResizeObserver reserves newly wrapped text on the next layout frame.
  await expect(async () => {
    const layout = await page.evaluate(() => {
      const map = document.querySelector<HTMLElement>('.webgame-map-slot');
      const dock = document.querySelector<HTMLElement>('.webgame-bottom-dock');
      const gameFrame = document.querySelector<HTMLElement>('.webgame-shell-v11 > div');
      const mobileQuest = document.querySelector<HTMLElement>('.webgame-mobile-quest');

      if (!map || !dock || !gameFrame) {
        return { error: 'Map, dock, or game frame is missing.' };
      }

      const dockRect = dock.getBoundingClientRect();
      const gameFrameRect = gameFrame.getBoundingClientRect();
      const gameFrameStyle = window.getComputedStyle(gameFrame);
      const mapStyle = window.getComputedStyle(map);
      const mobileQuestRect =
        mobileQuest && window.getComputedStyle(mobileQuest).display !== 'none'
          ? mobileQuest.getBoundingClientRect()
          : null;

      return {
        dockBottom: dockRect.bottom,
        dockHeight: dockRect.height,
        mapPaddingBottom: Number.parseFloat(mapStyle.paddingBottom),
        mobileQuestBottom: mobileQuestRect?.bottom ?? null,
        dockTop: dockRect.top,
        gameFrameInnerBottom:
          gameFrameRect.bottom - Number.parseFloat(gameFrameStyle.borderBottomWidth),
        gameFrameBorderBottom: Number.parseFloat(gameFrameStyle.borderBottomWidth),
      };
    });

    expect(layout).not.toHaveProperty('error');
    if ('error' in layout) return;

    expect(layout.gameFrameBorderBottom).toBeGreaterThanOrEqual(0);
    expect(layout.dockBottom).toBeLessThanOrEqual(layout.gameFrameInnerBottom + 1);
    expect(layout.dockBottom).toBeGreaterThanOrEqual(layout.gameFrameInnerBottom - 1);
    expect(layout.mapPaddingBottom).toBeGreaterThanOrEqual(layout.dockHeight - 2);
    if (layout.mobileQuestBottom !== null) {
      expect(layout.mobileQuestBottom).toBeLessThan(layout.dockTop);
    }
  }).toPass({ timeout: 5000 });
}

export async function expectNoSeriousOrCriticalAxeViolations(page: Page, include?: string) {
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  if (include) {
    builder = builder.include(include);
  }

  const results = await builder.analyze();
  const violations = results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      helpUrl: violation.helpUrl,
      targets: violation.nodes.map((node) => node.target),
    }));

  expect(
    violations,
    `Serious or critical accessibility violations:\n${JSON.stringify(violations, null, 2)}`,
  ).toEqual([]);
}

export async function expectMapRendered(page: Page) {
  const mapSlot = page.getByTestId('webgame-map-slot');
  await expect(mapSlot).toBeVisible();
  await expect(mapSlot.locator('canvas').first()).toBeVisible({ timeout: 30_000 });

  const canvasBox = await mapSlot.locator('canvas').first().boundingBox();
  expect(canvasBox?.width ?? 0).toBeGreaterThan(100);
  expect(canvasBox?.height ?? 0).toBeGreaterThan(100);

  const screenshot = await mapSlot.screenshot();
  const sample = samplePngColors(screenshot);
  expect(sample.pixelCount).toBeGreaterThan(10_000);
  expect(sample.uniqueColors).toBeGreaterThan(8);
}

function samplePngColors(png: Buffer) {
  const signature = png.subarray(0, 8).toString('hex');
  if (signature !== '89504e470d0a1a0a') {
    throw new Error('Expected a PNG screenshot.');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(Buffer.from(data));
    } else if (type === 'IEND') {
      break;
    }
    offset += length + 12;
  }

  if (bitDepth !== 8 || ![2, 6].includes(colorType)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
  }

  const channels = colorType === 6 ? 4 : 3;
  const rowBytes = width * channels;
  const inflated = inflateSync(Buffer.concat(idatChunks));
  const previous = Buffer.alloc(rowBytes);
  const current = Buffer.alloc(rowBytes);
  const colors = new Set<string>();
  const pixelStep = Math.max(1, Math.floor((width * height) / 2048));
  let pixelIndex = 0;

  for (let y = 0; y < height; y += 1) {
    const sourceOffset = y * (rowBytes + 1);
    const filter = inflated[sourceOffset];
    const source = inflated.subarray(sourceOffset + 1, sourceOffset + 1 + rowBytes);
    unfilterPngRow(filter, source, current, previous, channels);

    for (let x = 0; x < width; x += 1) {
      if (pixelIndex % pixelStep === 0) {
        const i = x * channels;
        colors.add(
          `${current[i]},${current[i + 1]},${current[i + 2]},${channels === 4 ? current[i + 3] : 255}`,
        );
      }
      pixelIndex += 1;
    }
    previous.set(current);
  }

  return { pixelCount: width * height, uniqueColors: colors.size };
}

function unfilterPngRow(
  filter: number,
  source: Buffer,
  current: Buffer,
  previous: Buffer,
  bytesPerPixel: number,
) {
  for (let index = 0; index < source.length; index += 1) {
    const left = index >= bytesPerPixel ? current[index - bytesPerPixel] : 0;
    const up = previous[index] ?? 0;
    const upperLeft = index >= bytesPerPixel ? previous[index - bytesPerPixel] : 0;
    const predictor =
      filter === 0
        ? 0
        : filter === 1
          ? left
          : filter === 2
            ? up
            : filter === 3
              ? Math.floor((left + up) / 2)
              : paethPredictor(left, up, upperLeft);
    current[index] = (source[index] + predictor) & 0xff;
  }
}

function paethPredictor(left: number, up: number, upperLeft: number) {
  const estimate = left + up - upperLeft;
  const leftDistance = Math.abs(estimate - left);
  const upDistance = Math.abs(estimate - up);
  const upperLeftDistance = Math.abs(estimate - upperLeft);
  if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) return left;
  if (upDistance <= upperLeftDistance) return up;
  return upperLeft;
}
