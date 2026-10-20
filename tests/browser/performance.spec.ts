import { expect, Page, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform, release } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { enterTtown, expectMapRendered, installPageErrorGuard } from './qa-helpers';

const SAMPLE_DURATION_MS = 5_000;
const SAMPLE_COUNT = 3;
const WARM_UP_DURATION_MS = 2_000;
const DEFAULT_MAX_FPS_DECLINE_PERCENT = 5;
const VIEWPORT = { width: 1280, height: 900 };

type RafSample = {
  frameCount: number;
  elapsedMs: number;
  fps: number;
  frameIntervalP50Ms: number;
  frameIntervalP95Ms: number;
  maxFrameIntervalMs: number;
  framesOver50Ms: number;
};

test('records a repeatable five-second map frame-cadence sample', async ({
  browser,
  browserName,
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize(VIEWPORT);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    localStorage.setItem('ttown:map-atmosphere:v1', 'day');
  });
  const guard = installPageErrorGuard(page);

  await enterTtown(page);
  await expectMapRendered(page);
  await expect(page.getByTestId('webgame-map-slot')).toBeVisible();
  await collectRafSample(page, WARM_UP_DURATION_MS);

  const samples: RafSample[] = [];
  for (let index = 0; index < SAMPLE_COUNT; index += 1) {
    samples.push(await collectRafSample(page, SAMPLE_DURATION_MS));
  }

  const frontendRoot = resolve(process.env.QA_FRONTEND_ROOT ?? process.cwd());
  const git = readGitMetadata(frontendRoot);
  const qaHarnessRoot = process.cwd();
  const qaHarnessGit = readGitMetadata(qaHarnessRoot);
  const browserVersion = browser.version();
  const cpuModel = cpus()[0]?.model ?? 'unknown';
  const medianFps = round(median(samples.map((sample) => sample.fps)));
  const reportPath = resolve(
    process.env.QA_PERF_OUTPUT_PATH ??
      `qa-reports/performance/fps-${safeLabel(process.env.QA_PERF_LABEL ?? 'current')}.json`,
  );
  const baselinePath = process.env.QA_FPS_BASELINE_PATH
    ? resolve(process.env.QA_FPS_BASELINE_PATH)
    : undefined;
  const maxDeclinePercent = readNonNegativeNumber(
    process.env.QA_FPS_MAX_DECLINE_PERCENT,
    DEFAULT_MAX_FPS_DECLINE_PERCENT,
  );
  const runtime = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      '[data-testid="webgame-map-slot"] canvas',
    );
    return {
      visibilityState: document.visibilityState,
      hasFocus: document.hasFocus(),
      devicePixelRatio: window.devicePixelRatio,
      userAgent: navigator.userAgent,
      canvasCssWidth: canvas?.getBoundingClientRect().width ?? null,
      canvasCssHeight: canvas?.getBoundingClientRect().height ?? null,
      canvasPixelWidth: canvas?.width ?? null,
      canvasPixelHeight: canvas?.height ?? null,
    };
  });
  const report = {
    schemaVersion: 1,
    kind: 'ttown-map-frame-cadence',
    label: process.env.QA_PERF_LABEL ?? 'current',
    generatedAt: new Date().toISOString(),
    source: {
      root: frontendRoot,
      sha: process.env.QA_PERF_SHA ?? git.sha,
      dirty: git.dirty,
    },
    qaHarness: {
      root: qaHarnessRoot,
      sha: qaHarnessGit.sha,
      dirty: qaHarnessGit.dirty,
      fingerprint: createQaHarnessFingerprint(qaHarnessRoot),
    },
    environment: {
      platform: platform(),
      release: release(),
      arch: arch(),
      cpuModel,
      browserName,
      browserVersion,
      viewport: VIEWPORT,
      headless: true,
      runtime,
    },
    run: {
      mode: 'idle-map-request-animation-frame',
      sampleDurationMs: SAMPLE_DURATION_MS,
      sampleCount: SAMPLE_COUNT,
      warmUpDurationMs: WARM_UP_DURATION_MS,
      atmosphereSetting: 'day',
      exclusiveRunConfirmed: process.env.QA_PERF_EXCLUSIVE === 'true',
      featureFlags: effectiveFeatureFlags(),
    },
    measurement: {
      samples,
      medianFps,
    },
    comparison: {
      status: 'recorded',
      baselinePath: baselinePath ?? null,
      baselineSha: null as string | null,
      baselineMedianFps: null as number | null,
      fpsDeclinePercent: null as number | null,
      maxFpsDeclinePercent: maxDeclinePercent,
      compatibilityIssues: [] as string[],
      passed: null as boolean | null,
    },
  };

  if (baselinePath) {
    const baseline = readFpsBaseline(baselinePath);
    const compatibilityIssues = findCompatibilityIssues(baseline, report);
    const fpsDeclinePercent = round(
      Math.max(0, ((baseline.measurement.medianFps - medianFps) / baseline.measurement.medianFps) * 100),
    );
    const passed = compatibilityIssues.length === 0 && fpsDeclinePercent <= maxDeclinePercent;
    report.comparison = {
      status: compatibilityIssues.length > 0 ? 'invalid' : passed ? 'pass' : 'fail',
      baselinePath,
      baselineSha: baseline.source.sha,
      baselineMedianFps: baseline.measurement.medianFps,
      fpsDeclinePercent,
      maxFpsDeclinePercent: maxDeclinePercent,
      compatibilityIssues,
      passed,
    };
  }

  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(
    `[map-performance] median ${medianFps} FPS across ${SAMPLE_COUNT} x ${SAMPLE_DURATION_MS} ms; report: ${reportPath}\n`,
  );

  guard.assertClean();
  expect(runtime.visibilityState).toBe('visible');
  expect(samples.every((sample) => sample.frameCount > 1)).toBe(true);
  if (baselinePath) {
    expect(
      report.comparison.compatibilityIssues,
      `FPS reports are not comparable:\n${report.comparison.compatibilityIssues.join('\n')}`,
    ).toEqual([]);
    expect(report.comparison.fpsDeclinePercent).toBeLessThanOrEqual(maxDeclinePercent);
  }
});

async function collectRafSample(page: Page, durationMs: number): Promise<RafSample> {
  const timestamps = await page.evaluate(
    (sampleDurationMs) =>
      new Promise<number[]>((resolveSample) => {
        const frames: number[] = [];
        let startedAt: number | undefined;
        const onFrame = (timestamp: number) => {
          startedAt ??= timestamp;
          frames.push(timestamp);
          if (timestamp - startedAt >= sampleDurationMs) {
            resolveSample(frames);
            return;
          }
          requestAnimationFrame(onFrame);
        };
        requestAnimationFrame(onFrame);
      }),
    durationMs,
  );
  if (timestamps.length < 2) {
    throw new Error(`requestAnimationFrame produced only ${timestamps.length} frame(s).`);
  }
  const intervals = timestamps.slice(1).map((timestamp, index) => timestamp - timestamps[index]);
  const sortedIntervals = [...intervals].sort((left, right) => left - right);
  const elapsedMs = timestamps[timestamps.length - 1] - timestamps[0];
  return {
    frameCount: timestamps.length,
    elapsedMs: round(elapsedMs),
    fps: round(((timestamps.length - 1) * 1_000) / elapsedMs),
    frameIntervalP50Ms: round(percentile(sortedIntervals, 0.5)),
    frameIntervalP95Ms: round(percentile(sortedIntervals, 0.95)),
    maxFrameIntervalMs: round(sortedIntervals[sortedIntervals.length - 1]),
    framesOver50Ms: intervals.filter((interval) => interval > 50).length,
  };
}

function percentile(sortedValues: number[], percentileValue: number) {
  const index = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil(sortedValues.length * percentileValue) - 1),
  );
  return sortedValues[index];
}

function median(values: number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function round(value: number) {
  return Math.round(value * 1_000) / 1_000;
}

function safeLabel(value: string) {
  return value.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '') || 'current';
}

function readNonNegativeNumber(value: string | undefined, fallback: number) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Expected a non-negative number, received: ${value}`);
  }
  return parsed;
}

function readGitMetadata(sourceRoot: string) {
  const shaResult = spawnSync('git', ['-C', sourceRoot, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  });
  const statusResult = spawnSync(
    'git',
    ['-C', sourceRoot, 'status', '--porcelain', '--untracked-files=normal'],
    { encoding: 'utf8' },
  );
  return {
    sha: shaResult.status === 0 ? shaResult.stdout.trim() : null,
    dirty: statusResult.status === 0 ? statusResult.stdout.trim().length > 0 : null,
  };
}

function effectiveFeatureFlags() {
  return {
    uiV2: process.env.VITE_TTOWN_UI_V2 ?? 'unset',
    portraits: process.env.VITE_TTOWN_PORTRAITS_V1 ?? 'unset',
    mapAtmosphere: process.env.VITE_TTOWN_MAP_ATMOSPHERE ?? 'unset',
    sponsorBoard: process.env.VITE_TTOWN_SPONSOR_BOARD ?? 'unset',
  };
}

type FpsReport = {
  source: { sha: string | null; dirty: boolean | null };
  qaHarness: {
    sha: string | null;
    dirty: boolean | null;
    fingerprint: string;
  };
  environment: {
    platform: string;
    release: string;
    arch: string;
    cpuModel: string;
    browserName: string;
    browserVersion: string;
    viewport: { width: number; height: number };
    headless: boolean;
  };
  run: {
    mode: string;
    sampleDurationMs: number;
    sampleCount: number;
    exclusiveRunConfirmed: boolean;
    featureFlags: Record<string, string>;
  };
  measurement: { medianFps: number };
};

function readFpsBaseline(path: string): FpsReport {
  if (!existsSync(path)) {
    throw new Error(`FPS baseline report does not exist: ${path}`);
  }
  const report = JSON.parse(readFileSync(path, 'utf8')) as FpsReport;
  if (!Number.isFinite(report?.measurement?.medianFps) || report.measurement.medianFps <= 0) {
    throw new Error(`FPS baseline report has no valid medianFps: ${path}`);
  }
  return report;
}

function findCompatibilityIssues(baseline: FpsReport, current: FpsReport) {
  const issues: string[] = [];
  const compare = (label: string, baselineValue: unknown, currentValue: unknown) => {
    if (JSON.stringify(baselineValue) !== JSON.stringify(currentValue)) {
      issues.push(`${label} differs: baseline=${JSON.stringify(baselineValue)}, current=${JSON.stringify(currentValue)}`);
    }
  };
  compare('platform', baseline.environment.platform, current.environment.platform);
  compare('OS release', baseline.environment.release, current.environment.release);
  compare('architecture', baseline.environment.arch, current.environment.arch);
  compare('CPU model', baseline.environment.cpuModel, current.environment.cpuModel);
  compare('browser name', baseline.environment.browserName, current.environment.browserName);
  compare('browser version', baseline.environment.browserVersion, current.environment.browserVersion);
  compare('viewport', baseline.environment.viewport, current.environment.viewport);
  compare('headless mode', baseline.environment.headless, current.environment.headless);
  compare('measurement mode', baseline.run.mode, current.run.mode);
  compare('sample duration', baseline.run.sampleDurationMs, current.run.sampleDurationMs);
  compare('sample count', baseline.run.sampleCount, current.run.sampleCount);
  compare('feature flags', baseline.run.featureFlags, current.run.featureFlags);
  compare(
    'QA harness fingerprint',
    baseline.qaHarness.fingerprint,
    current.qaHarness.fingerprint,
  );
  if (baseline.source.dirty !== false) issues.push('baseline source worktree is not recorded as clean');
  if (current.source.dirty !== false) issues.push('current source worktree is not recorded as clean');
  if (baseline.qaHarness.dirty !== false) issues.push('baseline QA harness is not recorded as clean');
  if (current.qaHarness.dirty !== false) issues.push('current QA harness is not recorded as clean');
  if (!baseline.run.exclusiveRunConfirmed) issues.push('baseline run was not confirmed exclusive');
  if (!current.run.exclusiveRunConfirmed) issues.push('current run was not confirmed exclusive');
  return issues;
}

function createQaHarnessFingerprint(root: string) {
  const files = [
    'playwright.config.ts',
    'scripts/run-browser-qa.mjs',
    'tests/browser/performance.spec.ts',
    'tests/browser/qa-helpers.ts',
  ];
  const hash = createHash('sha256');
  for (const file of files) {
    const absolutePath = join(root, file);
    hash.update(relative(root, absolutePath));
    hash.update('\0');
    hash.update(readFileSync(absolutePath));
    hash.update('\0');
  }
  return hash.digest('hex');
}
