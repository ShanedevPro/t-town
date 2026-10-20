#!/usr/bin/env node
import { resolve } from 'node:path';
import { loadLocalConfig, run } from './setup-local-backend.mjs';
const envFile =
  process.argv
    .slice(2)
    .find((x) => x.startsWith('--env='))
    ?.slice(6) || '.env.local';
try {
  const values = loadLocalConfig(envFile);
  run('docker', [
    'compose',
    '-p',
    values.TTOWN_COMPOSE_PROJECT || 'ttown-community',
    '--env-file',
    resolve(envFile),
    '--profile',
    'dashboard',
    'up',
    '-d',
    'dashboard',
  ]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
