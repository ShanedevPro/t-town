import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, Graphics, Text } from '@pixi/react';
import { TextStyle, type Application } from 'pixi.js';
import { PetCompanion } from '../../../src/components/pet-adventure/PetCompanion';
import type { Player } from '../../../convex/aiTown/player';
import { PET_DIRECTIONS, petAnimationPath } from '../../../data/petAdventure/animation';

const pets = ['cat', 'dog', 'fox', 'capybara'];
declare global {
  interface Window {
    petMotionApps: Record<string, Application>;
  }
}
window.petMotionApps = {};
const map = {
  width: 15,
  height: 5,
  objectTiles: [Array.from({ length: 15 }, () => Array(5).fill(-1))],
};
const label = new TextStyle({ fill: '#245970', fontSize: 11, fontFamily: 'sans-serif' });
const corners = [
  { x: 5, y: 1 },
  { x: 8, y: 1 },
  { x: 8, y: 3 },
  { x: 5, y: 3 },
];

function Review() {
  const [walking, setWalking] = useState(true);
  const [clock, setClock] = useState(0);
  const [frame, setFrame] = useState(0);
  const [poseMode, setPoseMode] = useState<'walk' | 'idle'>('walk');
  useEffect(() => {
    let request = 0,
      previous = 0,
      elapsed = clock;
    const tick = (now: number) => {
      if (previous && walking) elapsed += Math.min((now - previous) / 1000, 0.1);
      previous = now;
      setClock(elapsed);
      if (walking) setFrame(Math.floor(now / 180) % 4);
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [walking]);
  const travel = (clock * 0.75) % 10;
  const edges = [3, 2, 3, 2];
  let remaining = travel,
    edge = 0;
  while (remaining >= edges[edge] && edge < 3) {
    remaining -= edges[edge];
    edge++;
  }
  const a = corners[edge],
    b = corners[(edge + 1) % 4];
  const position = {
    x: a.x + ((b.x - a.x) * remaining) / edges[edge],
    y: a.y + ((b.y - a.y) * remaining) / edges[edge],
  };
  const player = {
    position,
    facing: { dx: (b.x - a.x) / edges[edge], dy: (b.y - a.y) / edges[edge] },
    speed: walking ? 0.75 : 0,
  } as Player;
  return (
    <main>
      <h1>Pet walking review</h1>
      <p>Cat, dog, fox and capybara · matched standing art · clear feet · continuous following.</p>
      <button
        onClick={() => {
          setWalking(!walking);
          setPoseMode(walking ? 'idle' : 'walk');
        }}
      >
        {walking ? 'Stop walking' : 'Walk again'}
      </button>
      {!walking && (
        <button
          onClick={() => {
            setPoseMode('walk');
            setFrame((frame + 1) % 4);
          }}
        >
          Next walking pose
        </button>
      )}
      {!walking && <button onClick={() => setPoseMode('idle')}>Stand</button>}
      <h2>Four directions</h2>
      <section className="pose-grid">
        {pets.map((species) => (
          <article key={species}>
            <h3>{species}</h3>
            <div className="directions">
              {PET_DIRECTIONS.map((direction) => (
                <div key={direction}>
                  <img
                    alt={`${species} ${direction}`}
                    src={petAnimationPath(
                      species,
                      poseMode,
                      direction,
                      poseMode === 'walk' ? frame : 0,
                    )}
                  />
                  <small>{direction}</small>
                </div>
              ))}
            </div>
          </article>
        ))}
      </section>
      <h2>Following at normal town speed</h2>
      <p>Blue marker = owner’s feet. These canvases use the real PetCompanion component.</p>
      <section className="follow-grid">
        {pets.map((species) => (
          <article key={species}>
            <h3>{species}</h3>
            <Stage
              width={480}
              height={160}
              options={{ backgroundColor: 0xe8e8cf, antialias: false }}
              onMount={(app) => {
                window.petMotionApps[species] = app;
              }}
            >
              <Graphics
                draw={(graphics) => {
                  graphics.clear();
                  graphics.lineStyle(1, 0xb8bba2, 0.6);
                  for (let x = 0; x < 480; x += 32) graphics.moveTo(x, 0).lineTo(x, 160);
                  for (let y = 0; y < 160; y += 32) graphics.moveTo(0, y + 16).lineTo(480, y + 16);
                  graphics
                    .beginFill(0x337b9d)
                    .drawCircle((position.x + 0.5) * 32, (position.y + 0.5) * 32 + 16, 4)
                    .endFill();
                }}
              />
              <Text
                text="Owner"
                x={(position.x + 0.5) * 32}
                y={(position.y + 0.5) * 32 + 22}
                anchor={[0.5, 0]}
                style={label}
              />
              <PetCompanion
                species={species}
                name={species}
                player={player}
                worldMap={map}
                tileDim={32}
              />
            </Stage>
          </article>
        ))}
      </section>
    </main>
  );
}
const style = document.createElement('style');
style.textContent = `*{box-sizing:border-box}body{margin:0;background:#f4efe2;color:#29392f;font:16px system-ui}main{max-width:1100px;margin:auto;padding:24px}h1{font-size:28px}h2{font-size:20px;margin-top:28px}h3{font-size:16px;text-transform:capitalize;margin:0 0 12px}p{line-height:1.5;color:#586355}button{padding:12px 20px;background:#385a46;color:white;border:0;border-radius:6px;font:inherit;min-height:44px}.pose-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}.follow-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}article{padding:16px;background:#fffaf0;border:1px solid #c9c5af;border-radius:10px;overflow:hidden}.directions{display:flex;justify-content:space-around}.directions div{text-align:center}.directions img{width:96px;height:96px;object-fit:contain;image-rendering:pixelated}.directions small{display:block}canvas{max-width:100%;height:auto!important}@media(max-width:650px){main{padding:16px}.pose-grid,.follow-grid{grid-template-columns:1fr}.directions img{width:64px;height:64px}}`;
document.head.appendChild(style);
const root = createRoot(document.getElementById('root')!);
root.render(<Review />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
