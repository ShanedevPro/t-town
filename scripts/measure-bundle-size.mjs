import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const DEFAULT_MAX_RAW_JS_DELTA_BYTES = 80 * 1024;

function parseArguments(argv) {
  const options = {
    dist: 'dist',
    out: 'qa-reports/performance/bundle-current.json',
    sourceRoot: process.cwd(),
    label: 'current',
    baseline: undefined,
    maxRawJsDeltaBytes: DEFAULT_MAX_RAW_JS_DELTA_BYTES,
    sha: process.env.QA_PERF_SHA,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = argv[index + 1];
    if (
      ['--dist', '--out', '--source-root', '--label', '--baseline', '--max-js-delta-bytes', '--sha'].includes(
        argument,
      )
    ) {
      if (!value || value.startsWith('--')) {
        throw new Error(`${argument} requires a value.`);
      }
      index += 1;
      if (argument === '--dist') options.dist = value;
      if (argument === '--out') options.out = value;
      if (argument === '--source-root') options.sourceRoot = value;
      if (argument === '--label') options.label = value;
      if (argument === '--baseline') options.baseline = value;
      if (argument === '--sha') options.sha = value;
      if (argument === '--max-js-delta-bytes') {
        options.maxRawJsDeltaBytes = Number(value);
      }
      continue;
    }
    if (argument === '--help') {
      printHelp();
      process.exit(0);
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!Number.isFinite(options.maxRawJsDeltaBytes) || options.maxRawJsDeltaBytes < 0) {
    throw new Error('--max-js-delta-bytes must be a non-negative number.');
  }
  return options;
}

function printHelp() {
  process.stdout.write(`Usage: node scripts/measure-bundle-size.mjs [options]\n\n`);
  process.stdout.write(`  --dist <path>                 Vite output directory (default: dist)\n`);
  process.stdout.write(`  --out <path>                  JSON report path\n`);
  process.stdout.write(`  --source-root <path>          Git worktree that produced the build\n`);
  process.stdout.write(`  --label <label>               Report label (default: current)\n`);
  process.stdout.write(`  --baseline <report.json>      Compare against an earlier report\n`);
  process.stdout.write(`  --max-js-delta-bytes <bytes>  Raw JS delta budget (default: 81920)\n`);
  process.stdout.write(`  --sha <sha>                   Override the recorded source SHA\n`);
}

function collectJavaScriptFiles(root) {
  const files = [];
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const absolutePath = resolve(directory, entry.name);
      if (entry.isDirectory()) {
        visit(absolutePath);
      } else if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.endsWith('.js.map')) {
        files.push(absolutePath);
      }
    }
  };
  visit(root);
  return files.sort((left, right) => left.localeCompare(right));
}

function readGitMetadata(sourceRoot, shaOverride) {
  const shaResult = spawnSync('git', ['-C', sourceRoot, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  });
  const statusResult = spawnSync(
    'git',
    ['-C', sourceRoot, 'status', '--porcelain', '--untracked-files=normal'],
    { encoding: 'utf8' },
  );
  return {
    sha: shaOverride ?? (shaResult.status === 0 ? shaResult.stdout.trim() : null),
    dirty: statusResult.status === 0 ? statusResult.stdout.trim().length > 0 : null,
  };
}

function readBaseline(path) {
  if (!existsSync(path)) {
    throw new Error(`Baseline bundle report does not exist: ${path}`);
  }
  const report = JSON.parse(readFileSync(path, 'utf8'));
  const rawBytes = report?.measurement?.totals?.rawBytes;
  const gzipBytes = report?.measurement?.totals?.gzipBytes;
  if (!Number.isFinite(rawBytes) || !Number.isFinite(gzipBytes)) {
    throw new Error(`Baseline bundle report is missing measurement totals: ${path}`);
  }
  if (typeof report?.tool?.sha256 !== 'string') {
    throw new Error(`Baseline bundle report is missing its tool fingerprint: ${path}`);
  }
  return { report, rawBytes, gzipBytes, toolSha256: report.tool.sha256 };
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  const sourceRoot = resolve(options.sourceRoot);
  const distPath = resolve(sourceRoot, options.dist);
  const outPath = resolve(options.out);
  const baselinePath = options.baseline ? resolve(options.baseline) : undefined;

  if (!existsSync(distPath) || !statSync(distPath).isDirectory()) {
    throw new Error(`Build output directory does not exist: ${distPath}`);
  }

  const javascriptFiles = collectJavaScriptFiles(distPath);
  if (javascriptFiles.length === 0) {
    throw new Error(`No emitted JavaScript files were found under ${distPath}.`);
  }

  const files = javascriptFiles.map((absolutePath) => {
    const contents = readFileSync(absolutePath);
    return {
      path: relative(distPath, absolutePath),
      rawBytes: contents.byteLength,
      gzipBytes: gzipSync(contents, { level: 9 }).byteLength,
    };
  });
  const totals = files.reduce(
    (result, file) => ({
      rawBytes: result.rawBytes + file.rawBytes,
      gzipBytes: result.gzipBytes + file.gzipBytes,
    }),
    { rawBytes: 0, gzipBytes: 0 },
  );

  const git = readGitMetadata(sourceRoot, options.sha);
  const baseline = baselinePath ? readBaseline(baselinePath) : undefined;
  const toolSha256 = createHash('sha256')
    .update(readFileSync(fileURLToPath(import.meta.url)))
    .digest('hex');
  const toolCompatible = baseline ? baseline.toolSha256 === toolSha256 : null;
  const compatibilityIssues = baseline
    ? [
        ...(toolCompatible ? [] : ['baseline and current reports use different tool fingerprints']),
        ...(baseline.report?.source?.dirty === false
          ? []
          : ['baseline source worktree is not recorded as clean']),
        ...(git.dirty === false ? [] : ['current source worktree is not recorded as clean']),
        ...(typeof baseline.report?.source?.sha === 'string'
          ? []
          : ['baseline source SHA is missing']),
        ...(typeof git.sha === 'string' ? [] : ['current source SHA is missing']),
      ]
    : [];
  const rawJsDeltaBytes = baseline ? totals.rawBytes - baseline.rawBytes : null;
  const gzipJsDeltaBytes = baseline ? totals.gzipBytes - baseline.gzipBytes : null;
  const passed = baseline
    ? compatibilityIssues.length === 0 && rawJsDeltaBytes <= options.maxRawJsDeltaBytes
    : null;
  const report = {
    schemaVersion: 1,
    kind: 'ttown-bundle-size',
    label: options.label,
    generatedAt: new Date().toISOString(),
    tool: {
      version: 1,
      sha256: toolSha256,
    },
    source: {
      root: sourceRoot,
      sha: git.sha,
      dirty: git.dirty,
    },
    measurement: {
      distPath,
      javascriptFileCount: files.length,
      files,
      totals,
    },
    comparison: {
      status: baseline
        ? compatibilityIssues.length > 0
          ? 'invalid'
          : passed
            ? 'pass'
            : 'fail'
        : 'recorded',
      baselinePath: baselinePath ?? null,
      baselineLabel: baseline?.report?.label ?? null,
      baselineSha: baseline?.report?.source?.sha ?? null,
      baselineRawJsBytes: baseline?.rawBytes ?? null,
      baselineGzipJsBytes: baseline?.gzipBytes ?? null,
      rawJsDeltaBytes,
      gzipJsDeltaBytes,
      maxRawJsDeltaBytes: options.maxRawJsDeltaBytes,
      toolCompatible,
      compatibilityIssues,
      passed,
    },
  };

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  const headline = `${options.label}: ${totals.rawBytes} raw JS bytes, ${totals.gzipBytes} gzip bytes`;
  process.stdout.write(`[bundle-size] ${headline}\n`);
  process.stdout.write(`[bundle-size] report: ${outPath}\n`);
  if (baseline) {
    process.stdout.write(
      `[bundle-size] raw delta: ${rawJsDeltaBytes} bytes (limit: ${options.maxRawJsDeltaBytes})\n`,
    );
    if (compatibilityIssues.length > 0) {
      process.stderr.write(
        `[bundle-size] INVALID: ${compatibilityIssues.join('; ')}.\n`,
      );
      process.exitCode = 1;
    } else if (!passed) {
      process.stderr.write(
        `[bundle-size] FAIL: ${basename(outPath)} exceeds the raw JavaScript delta budget.\n`,
      );
      process.exitCode = 1;
    }
  } else {
    process.stdout.write('[bundle-size] record-only: no baseline report was supplied.\n');
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(`[bundle-size] ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
