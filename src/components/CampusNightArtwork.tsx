import { Sprite } from '@pixi/react';
import * as PIXI from 'pixi.js';
import { useEffect, useState } from 'react';
import type { WorldMap } from '../../convex/aiTown/worldMap';

/** One cached visible-map frame per atlas. The collision marker row is not drawn. */
const frames = new Map<string, Promise<PIXI.Texture>>();
type MapDimensions = Pick<WorldMap, 'width' | 'height' | 'tileDim' | 'tileSetDimX' | 'tileSetDimY'>;
function loadFrame(url: string, map: MapDimensions) {
  const key = `${url}:${map.width}:${map.height}:${map.tileDim}:${map.tileSetDimX}:${map.tileSetDimY}`;
  let pending = frames.get(key);
  if (!pending) {
    pending = PIXI.Assets.load<PIXI.Texture>(url)
      .then((atlas) => {
        if (atlas.width !== map.tileSetDimX || atlas.height !== map.tileSetDimY) {
          throw new Error('Night atlas dimensions do not match this map.');
        }
        atlas.baseTexture.scaleMode = PIXI.SCALE_MODES.NEAREST;
        return new PIXI.Texture(
          atlas.baseTexture,
          new PIXI.Rectangle(0, 0, map.width * map.tileDim, map.height * map.tileDim),
        );
      })
      .catch((error: unknown) => {
        frames.delete(key);
        throw error;
      });
    frames.set(key, pending);
  }
  return pending;
}

/** Painted lighting above the day map, below all characters and interactive props. */
export function CampusNightArtwork({
  url,
  map,
  intensity,
}: {
  url: string;
  map: WorldMap;
  intensity: number;
}) {
  const [loaded, setLoaded] = useState<{ url: string; texture: PIXI.Texture }>();
  const target = intensity >= 1 ? 1 : 0;
  const texture = loaded?.url === url ? loaded.texture : undefined;
  const { width, height, tileDim, tileSetDimX, tileSetDimY } = map;

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void loadFrame(url, { width, height, tileDim, tileSetDimX, tileSetDimY })
        .then((result) => {
          if (!cancelled) setLoaded({ url, texture: result });
        })
        .catch(() => {
          // The original day map remains usable after an optional artwork failure.
        });
    };
    // Preload during daytime too, so scheduled switching needs no network round trip.
    load();
    window.addEventListener('online', load);
    return () => {
      cancelled = true;
      window.removeEventListener('online', load);
    };
  }, [url, target, width, height, tileDim, tileSetDimX, tileSetDimY]);

  return texture ? (
    <Sprite
      name="campus-night-artwork"
      texture={texture}
      x={0}
      y={0}
      alpha={target}
      eventMode="none"
    />
  ) : null;
}
