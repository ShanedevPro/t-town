import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, useApp } from '@pixi/react';
import type { Viewport } from 'pixi-viewport';
import { WorldMap } from '../../../convex/aiTown/worldMap';
import { toSerializedCampusWorldMap } from '../../../convex/campus/worldMaps';
import { PixiStaticMap } from '../../../src/components/PixiStaticMap';
import PixiViewport from '../../../src/components/PixiViewport';
import { CampusLightingLayer } from '../../../src/components/CampusLightingLayer';
import { getStreetlightPlacements } from '../../../src/components/game-shell/streetlights';
import {
  ATMOSPHERE_VISUALS,
  getAtmospherePhase,
  resolveStreetlightIntensity,
  getAtmosphereIcon,
} from '../../../src/components/game-shell/atmosphere';
import { Icon } from '../../../src/components/game-shell/shared';
import '../../../src/index.css';
import '../../../src/i18n';

const map = new WorldMap(toSerializedCampusWorldMap('thu_town'));
const lamps = getStreetlightPlacements('thu_town', map.tileSetUrl);

function Scene({
  width,
  height,
  intensity,
  focus,
  onMapClick,
}: {
  width: number;
  height: number;
  intensity: number;
  focus: number;
  onMapClick: () => void;
}) {
  const app = useApp();
  const viewport = useRef<Viewport>();
  useEffect(() => {
    if (!viewport.current) return;
    if (focus < 0) {
      viewport.current.setZoom(Math.min(width, height) / 1280);
      viewport.current.moveCenter(640, 640);
    } else {
      viewport.current.setZoom(3);
      viewport.current.moveCenter(lamps[focus].head.x * 32, lamps[focus].head.y * 32 + 18);
    }
  }, [focus, width, height]);
  return (
    <PixiViewport
      app={app}
      viewportRef={viewport}
      screenWidth={width}
      screenHeight={height}
      worldWidth={1280}
      worldHeight={1280}
      minScale={Math.min(width, height) / 1280}
      interactive
    >
      <PixiStaticMap map={map} onpointerup={onMapClick} />
      <CampusLightingLayer placements={lamps} tileDim={32} intensity={intensity} />
    </PixiViewport>
  );
}

function Preview() {
  const [minute, setMinute] = useState(1380);
  const [focus, setFocus] = useState(0);
  const [clicks, setClicks] = useState(0);
  const [width, setWidth] = useState(Math.min(window.innerWidth - 32, 1100));
  useEffect(() => {
    const resize = () => setWidth(Math.min(window.innerWidth - 32, 1100));
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const height = Math.min(680, window.innerHeight - 210);
  const timestamp = Date.UTC(2026, 8, 7, 0, minute - 480);
  const phase = getAtmospherePhase(timestamp);
  const visual = ATMOSPHERE_VISUALS[phase];
  const intensity = resolveStreetlightIntensity('auto', timestamp);
  return (
    <main
      style={{
        maxWidth: 1132,
        padding: 16,
        margin: 'auto',
        color: '#f5ead0',
        fontFamily: 'monospace',
      }}
    >
      <h1 style={{ fontSize: 22, margin: '0 0 10px' }}>T-Town · streetlight review</h1>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        {(
          [
            ['Day', 720],
            ['Dusk', 1170],
            ['Night', 1380],
            ['Dawn', 390],
          ] as const
        ).map(([label, value]) => (
          <button
            key={label}
            onClick={() => setMinute(value)}
            style={{
              padding: '8px 12px',
              background: minute === value ? '#dca82a' : '#fff0bd',
              color: '#24140d',
            }}
          >
            {label}
          </button>
        ))}
        <button onClick={() => setFocus(-1)}>Whole map</button>
        {lamps.map((lamp, index) => (
          <button key={lamp.id} onClick={() => setFocus(index)}>
            Lamp {index + 1}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
        <Icon name={getAtmosphereIcon(phase)} />
        <output data-testid="lighting-state">
          {phase} · intensity {intensity.toFixed(2)} · map clicks {clicks}
        </output>
      </div>
      <div
        style={{
          position: 'relative',
          width,
          height,
          overflow: 'hidden',
          border: '2px solid #cfa65f',
        }}
      >
        <div
          style={{
            filter: `brightness(${visual.brightness}) saturate(${visual.saturation}) contrast(${visual.contrast})`,
            transition: 'filter 2s',
          }}
        >
          <Stage width={width} height={height} options={{ backgroundColor: 0x486641 }}>
            <Scene
              width={width}
              height={height}
              intensity={intensity}
              focus={focus}
              onMapClick={() => setClicks((value) => value + 1)}
            />
          </Stage>
        </div>
        <div
          style={{
            pointerEvents: 'none',
            position: 'absolute',
            inset: 0,
            backgroundColor: visual.overlay,
            transition: 'background-color 2s',
          }}
        />
      </div>
      <p style={{ marginTop: 10, fontSize: 12 }}>
        Actual Pixi map and lighting component. Drag and scroll to check alignment; click the map to
        check input passes through.
      </p>
    </main>
  );
}
document.body.style.background = '#253128';
const root = createRoot(document.getElementById('root')!);
root.render(
  <React.StrictMode>
    <Preview />
  </React.StrictMode>,
);

if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
