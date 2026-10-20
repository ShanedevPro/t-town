import { existsSync, readFileSync } from 'node:fs';

import * as pkuMap from '../data/pku_core_map_v2.js';
import * as thuMap from '../data/tsinghua_core_map_v1.js';

function walkableComponentSizes(objectTiles: number[][][]) {
  const layer = objectTiles[0];
  const width = layer.length;
  const height = layer[0]?.length ?? 0;
  const remaining = new Set<string>();
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      if (layer[x][y] === -1) {
        remaining.add(`${x},${y}`);
      }
    }
  }

  const componentSizes: number[] = [];
  while (remaining.size > 0) {
    const [start] = remaining;
    remaining.delete(start);
    const pending = [start];
    let size = 0;
    while (pending.length > 0) {
      const current = pending.pop()!;
      size += 1;
      const [x, y] = current.split(',').map(Number);
      for (const [nextX, nextY] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ]) {
        const key = `${nextX},${nextY}`;
        if (remaining.delete(key)) {
          pending.push(key);
        }
      }
    }
    componentSizes.push(size);
  }
  return componentSizes.sort((a, b) => b - a);
}

describe('campus map pack builder', () => {
  const scriptUrl = new URL('./build_campus_map_pack.py', import.meta.url);
  const scriptSource = readFileSync(scriptUrl, 'utf8');
  const localWindowsPathPrefix = ['/mnt/c', 'Users'].join('/');
  const legacyAssetTypo = 'asse' + 'st';

  test('uses the two-image repo sample workflow instead of local machine paths', () => {
    expect(scriptSource).toContain('"docs" / "map-assets" / "tsinghua" / "source"');
    expect(scriptSource).toContain('full-image.png');
    expect(scriptSource).toContain('block.png');
    expect(scriptSource).not.toContain(localWindowsPathPrefix);
    expect(scriptSource).not.toContain(legacyAssetTypo);
    expect(scriptSource).not.toContain('tilesheet.png');
    expect(scriptSource).not.toContain('MASK_NAMES');
    expect(scriptSource).not.toContain('block-shadow.png');
    expect(scriptSource).not.toContain('ChatGPT Image May 5');
  });

  test('generated Tsinghua map uses the expected AI Town map contract', () => {
    expect(existsSync(new URL('../public/assets/tsinghua/tsinghua_core_tileset.png', import.meta.url))).toBe(true);
    expect(existsSync(new URL('../public/assets/tsinghua/tsinghua_collision_preview.png', import.meta.url))).toBe(true);

    expect(thuMap.tilesetpath).toBe('/ai-town/assets/tsinghua/tsinghua_core_tileset.png');
    expect(thuMap.tiledim).toBe(32);
    expect(thuMap.screenxtiles).toBe(40);
    expect(thuMap.screenytiles).toBe(40);
    expect(thuMap.tilesetpxw).toBe(1280);
    expect(thuMap.tilesetpxh).toBe(1312);
    expect(thuMap.mapwidth).toBe(40);
    expect(thuMap.mapheight).toBe(40);

    const objectValues = (thuMap.objmap as number[][][]).flat(2);
    expect(objectValues).toContain(-1);
    expect(objectValues.some((tile) => tile !== -1)).toBe(true);
  });

  test('generated PKU v2 map uses the expected AI Town map contract', () => {
    expect(
      existsSync(new URL('../public/assets/pku/v2/pku_core_tileset.png', import.meta.url)),
    ).toBe(true);
    expect(
      existsSync(new URL('../public/assets/pku/v2/pku_collision_preview.png', import.meta.url)),
    ).toBe(true);

    expect(pkuMap.tilesetpath).toBe('/ai-town/assets/pku/v2/pku_core_tileset.png');
    expect(pkuMap.tiledim).toBe(32);
    expect(pkuMap.screenxtiles).toBe(40);
    expect(pkuMap.screenytiles).toBe(40);
    expect(pkuMap.tilesetpxw).toBe(1280);
    expect(pkuMap.tilesetpxh).toBe(1312);
    expect(pkuMap.mapwidth).toBe(40);
    expect(pkuMap.mapheight).toBe(40);

    const objectValues = (pkuMap.objmap as number[][][]).flat(2);
    expect(objectValues).toContain(-1);
    expect(objectValues.some((tile) => tile !== -1)).toBe(true);
    expect(walkableComponentSizes(pkuMap.objmap as number[][][])).toEqual([462]);

    const requiredWalkableTiles = [
      [21, 0], // North gate.
      [3, 19], // West gate.
      [9, 13], // Boya Tower causeway.
      [16, 19], // Main lake bridge.
      [13, 28], // South footbridge.
      [23, 39], // South gate.
    ];
    for (const [x, y] of requiredWalkableTiles) {
      expect(pkuMap.objmap[0][x][y]).toBe(-1);
    }
  });
});
