import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

describe('frontend performance budget tooling', () => {
  const temporaryDirectories: string[] = [];
  const scriptPath = fileURLToPath(
    new URL('../scripts/measure-bundle-size.mjs', import.meta.url),
  );
  const projectRoot = dirname(dirname(scriptPath));

  afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test('records emitted JavaScript and fails when the raw delta exceeds its budget', () => {
    const workingDirectory = mkdtempSync(join(tmpdir(), 'ttown-bundle-budget-'));
    temporaryDirectories.push(workingDirectory);
    const baselineDist = join(workingDirectory, 'baseline-dist');
    const currentDist = join(workingDirectory, 'current-dist');
    const sourceRoot = join(workingDirectory, 'source');
    const baselineReport = join(workingDirectory, 'baseline.json');
    const passingReport = join(workingDirectory, 'passing.json');
    const failingReport = join(workingDirectory, 'failing.json');
    mkdirSync(baselineDist);
    mkdirSync(currentDist);
    mkdirSync(sourceRoot);
    writeFileSync(join(baselineDist, 'app.js'), 'a'.repeat(100));
    writeFileSync(join(currentDist, 'app.js'), 'b'.repeat(120));
    writeFileSync(join(sourceRoot, 'fixture.txt'), 'clean performance source');
    initializeGitFixture(sourceRoot);

    const baseline = runBundleMeasurement([
      '--dist',
      baselineDist,
      '--out',
      baselineReport,
      '--source-root',
      sourceRoot,
      '--label',
      'baseline',
    ]);
    expect(baseline.status).toBe(0);
    expect(JSON.parse(readFileSync(baselineReport, 'utf8')).comparison.status).toBe('recorded');

    const passing = runBundleMeasurement([
      '--dist',
      currentDist,
      '--out',
      passingReport,
      '--source-root',
      sourceRoot,
      '--baseline',
      baselineReport,
      '--max-js-delta-bytes',
      '20',
    ]);
    expect(passing.status).toBe(0);
    const passingJson = JSON.parse(readFileSync(passingReport, 'utf8'));
    expect(passingJson.comparison).toMatchObject({
      status: 'pass',
      rawJsDeltaBytes: 20,
      maxRawJsDeltaBytes: 20,
      passed: true,
    });

    const failing = runBundleMeasurement([
      '--dist',
      currentDist,
      '--out',
      failingReport,
      '--source-root',
      sourceRoot,
      '--baseline',
      baselineReport,
      '--max-js-delta-bytes',
      '19',
    ]);
    expect(failing.status).toBe(1);
    expect(JSON.parse(readFileSync(failingReport, 'utf8')).comparison).toMatchObject({
      status: 'fail',
      rawJsDeltaBytes: 20,
      passed: false,
    });
  });

  function runBundleMeasurement(arguments_: string[]) {
    return spawnSync(process.execPath, [scriptPath, ...arguments_], {
      cwd: projectRoot,
      encoding: 'utf8',
    });
  }

  function initializeGitFixture(sourceRoot: string) {
    expect(spawnSync('git', ['init'], { cwd: sourceRoot }).status).toBe(0);
    expect(spawnSync('git', ['add', '.'], { cwd: sourceRoot }).status).toBe(0);
    expect(
      spawnSync(
        'git',
        [
          '-c',
          'user.name=T-Town QA',
          '-c',
          'user.email=qa@example.test',
          'commit',
          '-m',
          'test fixture',
        ],
        { cwd: sourceRoot },
      ).status,
    ).toBe(0);
  }
});
