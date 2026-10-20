import { existsSync, rmSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { dist: { type: 'string', default: 'dist' } } });
const distRoot = resolve(values.dist);
const closedCampusAssets = [resolve(distRoot, 'assets/pku')];

for (const target of closedCampusAssets) {
  if (!target.startsWith(`${distRoot}${sep}`)) {
    throw new Error(`Refusing to prune a path outside the build directory: ${target}`);
  }
  if (!existsSync(target)) continue;
  rmSync(target, { recursive: true });
  console.log(`Removed closed-campus build assets: ${target.slice(distRoot.length + 1)}`);
}
