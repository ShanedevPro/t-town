import { existsSync } from 'node:fs';
import { getStreetlightPlacements, STREETLIGHT_ASSETS } from './streetlights';

const thuMap = '/ai-town/assets/tsinghua/tsinghua_core_tileset.png';

test('only the reviewed THU map receives the three streetlight anchors', () => {
  const lamps = getStreetlightPlacements('thu_town', thuMap);
  expect(lamps).toHaveLength(3);
  expect(new Set(lamps.map((lamp) => lamp.id)).size).toBe(3);
  for (const lamp of lamps) {
    expect(lamp.head.x).toBeGreaterThan(0);
    expect(lamp.head.x).toBeLessThan(40);
    expect(lamp.ground.y).toBeLessThan(40);
    expect(lamp.ground.y).toBeGreaterThan(lamp.head.y);
  }
  expect(getStreetlightPlacements('pku_town', thuMap)).toEqual([]);
  expect(getStreetlightPlacements(undefined, thuMap)).toEqual([]);
  expect(getStreetlightPlacements('thu_town', '/assets/future-map.png')).toEqual([]);
});

test('the three registered lamp states and shared ground light are available', () => {
  const lamps = getStreetlightPlacements('thu_town', thuMap);
  for (const asset of [
    ...Object.values(STREETLIGHT_ASSETS),
    ...lamps.map((lamp) => lamp.lit.asset),
  ]) {
    const path = asset.replace('/ai-town/', '');
    expect(existsSync(new URL(`../../../public/${path}`, import.meta.url))).toBe(true);
  }
});

test('lit patches only cover the lantern panes inside each exact reference crop', () => {
  for (const lamp of getStreetlightPlacements('thu_town', thuMap)) {
    expect(lamp.lit.glass).toHaveLength(2);
    for (const pane of lamp.lit.glass) {
      expect(pane.length % 2).toBe(0);
      for (let index = 0; index < pane.length; index += 2) {
        expect(pane[index]).toBeGreaterThan(0);
        expect(pane[index]).toBeLessThan(96);
        const worldY = lamp.lit.origin.y * 32 + pane[index + 1];
        expect(Math.abs(worldY - lamp.head.y * 32)).toBeLessThan(6);
      }
    }
  }
});
