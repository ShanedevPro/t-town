#!/usr/bin/env node
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { parse } from 'dotenv';

export function parseEnvText(text) {
  return new Map(Object.entries(parse(text)));
}
export function writeEnvValue(text, key, value) {
  const line = `${key}=${value}`;
  return new RegExp(`^${key}=`, 'm').test(text)
    ? text.replace(new RegExp(`^${key}=.*$`, 'm'), () => line)
    : `${text.trimEnd()}\n${line}\n`;
}
export function extractAdminKey(output) {
  const lines = output
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const valid = (value) => value?.length >= 20 && /^[A-Za-z0-9._:|=-]+$/.test(value);
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^Admin key:\s*(.*)$/i);
    if (match && valid(match[1] || lines[i + 1])) return match[1] || lines[i + 1];
  }
  const values = lines.filter((x) => !/^Admin key:$/i.test(x));
  if (values.length === 1 && valid(values[0])) return values[0];
  throw new Error(
    'Local admin-key generation failed. No key was printed; inspect the Docker backend.',
  );
}
export function validateLocalConfig(values) {
  const missing = ['LLM_API_URL', 'LLM_API_KEY', 'LLM_MODEL'].filter((k) => !values[k]?.trim());
  if (missing.length)
    throw new Error(
      `Missing contributor AI configuration: ${missing.join(', ')}. Copy .env.example to .env.local and add your own OpenAI-compatible provider root, API key and chat model. See docs/configuration.md.`,
    );
  for (const k of ['CONVEX_SELF_HOSTED_URL', 'VITE_CONVEX_URL']) {
    if (values[k] && !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(values[k]).hostname))
      throw new Error(
        `${k} must be loopback for local setup. See docs/self-hosting.md for real authentication.`,
      );
  }
  if (values.CONVEX_DEPLOYMENT || values.CONVEX_DEPLOY_KEY)
    throw new Error(
      'Local setup cannot select a cloud deployment. Use a separate self-hosting configuration.',
    );
  if (values.TTOWN_ENV !== 'development' || values.TTOWN_ALLOW_SIMULATED_IDENTITY !== 'true')
    throw new Error(
      'Local setup requires TTOWN_ENV=development and TTOWN_ALLOW_SIMULATED_IDENTITY=true.',
    );
  if (values.VITE_CLERK_PUBLISHABLE_KEY)
    throw new Error('Use a separate real-auth configuration; leave the local Clerk key empty.');
  for (const k of ['LLM_API_URL', 'LLM_EMBEDDING_API_URL'])
    if (values[k]) {
      const url = new URL(values[k]);
      if (
        !['https:', 'http:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        /\/v1\/?$/.test(url.pathname)
      )
        throw new Error(`${k} must be the provider root URL without credentials or /v1.`);
    }
  for (const k of ['PORT', 'SITE_PROXY_PORT', 'FRONTEND_PORT'])
    if (values[k] && (!/^\d+$/.test(values[k]) || +values[k] < 1024 || +values[k] > 65535))
      throw new Error(`Invalid ${k}.`);
  if (values.TTOWN_COMPOSE_PROJECT && !/^[a-z0-9][a-z0-9_-]*$/.test(values.TTOWN_COMPOSE_PROJECT))
    throw new Error('Invalid TTOWN_COMPOSE_PROJECT.');
}
export function loadLocalConfig(envFile = '.env.local') {
  if (!existsSync(envFile))
    throw new Error(
      `Missing ${envFile}. Run: cp .env.example .env.local and configure your own AI provider.`,
    );
  const values = Object.fromEntries(
    Object.entries(parse(readFileSync(envFile, 'utf8'))).filter(([, value]) => value !== ''),
  );
  validateLocalConfig(values);
  return values;
}
export function run(command, args, { sensitive = false, capture = false, env = process.env } = {}) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env,
    encoding: 'utf8',
    stdio: capture || sensitive ? 'pipe' : 'inherit',
  });
  if (result.error || result.status !== 0 || result.signal) {
    // Captured errors may contain provider keys or local admin credentials.
    throw new Error(
      `${command} ${sensitive ? '<redacted arguments>' : args.join(' ')} failed. Check the required tool/configuration; no secret output is shown.`,
    );
  }
  return `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
}
export function localToolEnv(values) {
  const env = {
    ...process.env,
    ...values,
    VITE_CLERK_PUBLISHABLE_KEY: '',
    VITE_TTOWN_ALLOW_SIMULATED_AUTH: 'true',
    CONVEX_TMPDIR: process.env.CONVEX_TMPDIR || '/tmp',
  };
  delete env.CONVEX_DEPLOYMENT;
  delete env.CONVEX_DEPLOY_KEY;
  return env;
}
export async function setupLocal(envFile = '.env.local') {
  if (+process.versions.node.split('.')[0] !== 22) throw new Error('Use Node 22 LTS (nvm use).');
  let values = loadLocalConfig(envFile);
  try {
    run('docker', ['compose', 'version'], { sensitive: true });
    run('docker', ['info'], { sensitive: true });
  } catch {
    throw new Error(
      'Docker with the Compose plugin is required. Start Docker, then verify: docker info && docker compose version. Your save was not changed.',
    );
  }
  chmodSync(envFile, 0o600);
  let text = readFileSync(envFile, 'utf8');
  values.INSTANCE_NAME ||= 'ttown-community';
  values.INSTANCE_SECRET ||= randomBytes(32).toString('hex');
  text = writeEnvValue(
    writeEnvValue(text, 'INSTANCE_NAME', values.INSTANCE_NAME),
    'INSTANCE_SECRET',
    values.INSTANCE_SECRET,
  );
  writeFileSync(envFile, text, { mode: 0o600 });
  chmodSync(envFile, 0o600);
  const compose = (args) => [
    'compose',
    '-p',
    values.TTOWN_COMPOSE_PROJECT || 'ttown-community',
    '--env-file',
    resolve(envFile),
    ...args,
  ];
  run('docker', compose(['up', '-d', '--wait', 'backend']));
  const generated = run('docker', compose(['exec', '-T', 'backend', './generate_admin_key.sh']), {
    sensitive: true,
  });
  values.CONVEX_SELF_HOSTED_ADMIN_KEY = extractAdminKey(generated);
  values.CONVEX_SELF_HOSTED_URL = `http://127.0.0.1:${values.PORT || 3210}`;
  values.VITE_CONVEX_URL = values.CONVEX_SELF_HOSTED_URL;
  values.CLERK_JWT_ISSUER_DOMAIN ||= 'https://local-auth.invalid';
  text = readFileSync(envFile, 'utf8');
  for (const k of [
    'CONVEX_SELF_HOSTED_ADMIN_KEY',
    'CONVEX_SELF_HOSTED_URL',
    'VITE_CONVEX_URL',
    'CLERK_JWT_ISSUER_DOMAIN',
  ])
    text = writeEnvValue(text, k, values[k]);
  writeFileSync(envFile, text, { mode: 0o600 });
  chmodSync(envFile, 0o600);
  const changes = Object.entries(values)
    .filter(
      ([k, v]) =>
        /^(LLM_|OLLAMA_|TTOWN_|TOWN_DAILY_|CLERK_)/.test(k) &&
        !['TTOWN_COMPOSE_PROJECT'].includes(k) &&
        v !== '',
    )
    .map(([name, value]) => ({ name, value }));
  const synced = await fetch(values.CONVEX_SELF_HOSTED_URL + '/api/update_environment_variables', {
    method: 'POST',
    headers: {
      Authorization: `Convex ${values.CONVEX_SELF_HOSTED_ADMIN_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ changes }),
    signal: AbortSignal.timeout(15000),
  });
  if (!synced.ok) throw new Error(`Local environment sync failed (HTTP ${synced.status}).`);
  const env = localToolEnv(values);
  const cli = (args) =>
    run(
      process.execPath,
      ['node_modules/convex/bin/main.js', ...args, '--env-file', resolve(envFile)],
      { env },
    );
  cli(['dev', '--once', '--typecheck', 'enable']);
  cli(['run', 'schoolRegistry:importReviewedRegistry']);
  cli(['run', 'init:default']);
  console.log(
    `Local backend ready: ${values.CONVEX_SELF_HOSTED_URL}. Configuration and save stay private. API requests may use your provider credits.`,
  );
  return values;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const envFile =
    process.argv
      .slice(2)
      .find((x) => x.startsWith('--env='))
      ?.slice(6) || '.env.local';
  setupLocal(envFile).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
