#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { setupLocal, localToolEnv } from './setup-local-backend.mjs';
const envFile =
  process.argv
    .slice(2)
    .find((x) => x.startsWith('--env='))
    ?.slice(6) || '.env.local';
const children = [];
try {
  const values = await setupLocal(envFile);
  const env = localToolEnv(values);
  const port = values.FRONTEND_PORT || '5173';
  const start = (args) => {
    const child = spawn(process.execPath, args, { stdio: 'inherit', env });
    children.push(child);
    child.on('error', (error) => {
      console.error(error.message);
      stop(1);
    });
    child.on('exit', (code) => stop(code || 0));
  };
  let stopped = false;
  function stop(code = 0) {
    if (stopped) return;
    stopped = true;
    for (const child of children) child.kill('SIGTERM');
    process.exitCode = code;
  }
  process.on('SIGINT', () => stop());
  process.on('SIGTERM', () => stop());
  start(['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', port, '--strictPort']);
  start([
    'node_modules/convex/bin/main.js',
    'dev',
    '--env-file',
    resolve(envFile),
    '--typecheck',
    'enable',
  ]);
  console.log(
    `T-Town: http://127.0.0.1:${port}/ai-town/ — development identity only. Docker preserves the save when the frontend stops.`,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
