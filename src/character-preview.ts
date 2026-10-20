import * as PIXI from 'pixi.js';
import * as campus from '../data/pku_core_map_v2.js';
import { styleBCharacters } from '../data/styleBCharacters';
const manifest = { characters: styleBCharacters.map((c) => ({ ...c, id: c.name })) };
import { loadCharacterSpritesheet } from './components/characterSpritesheet';
import './character-preview.css';

type Direction = 'down' | 'left' | 'right' | 'up';
type Point = { x: number; y: number };
type Actor = {
  sprite: PIXI.Sprite;
  point: Point;
  direction: Direction;
  route: Point[];
  origin: Point;
  destination: Point;
};
const tile = campus.tiledim;
const looks = document.querySelector<HTMLElement>('#looks')!;
const host = document.querySelector<HTMLElement>('#map')!;
const status = document.querySelector<HTMLElement>('#status')!;
const playButton = document.querySelector<HTMLButtonElement>('#play')!;
const directionButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-direction]')];
const sequence = [0, 1, 2, 1];
let playing = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let direction: Direction = 'down';
let selected = 0;
let zoom = 1.5;
let displaySize = 40;
let previewEmoji = '';
let elapsed = 0;
let mode: 'pose' | 'loop' | 'click' = 'pose';
let frameChanges = 0;
let lastPhase = -1;
const errors: string[] = [];
window.addEventListener('error', (event) => errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));

function walkable(x: number, y: number) {
  return (
    x >= 0 &&
    y >= 0 &&
    x < campus.mapwidth &&
    y < campus.mapheight &&
    campus.objmap.every((layer: number[][]) => layer[x]?.[y] === -1)
  );
}

function nearest(point: Point): Point {
  let best = { x: 20, y: 18 };
  let distance = Infinity;
  for (let x = 0; x < campus.mapwidth; x++)
    for (let y = 0; y < campus.mapheight; y++) {
      if (!walkable(x, y)) continue;
      const d = (x - point.x) ** 2 + (y - point.y) ** 2;
      if (d < distance) {
        distance = d;
        best = { x, y };
      }
    }
  return best;
}

function path(from: Point, to: Point): Point[] {
  const start = nearest({ x: Math.round(from.x), y: Math.round(from.y) });
  const end = nearest(to);
  const key = (p: Point) => `${p.x},${p.y}`;
  const queue = [start];
  const parents = new Map<string, Point | null>([[key(start), null]]);
  let index = 0;
  while (index < queue.length) {
    const point = queue[index++];
    if (key(point) === key(end)) {
      const result: Point[] = [];
      let current: Point | null = point;
      while (current) {
        result.unshift(current);
        current = parents.get(key(current)) ?? null;
      }
      if (Math.abs(from.x - start.x) + Math.abs(from.y - start.y) < 0.01) result.shift();
      return result;
    }
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const next = { x: point.x + dx, y: point.y + dy };
      if (walkable(next.x, next.y) && !parents.has(key(next))) {
        parents.set(key(next), point);
        queue.push(next);
      }
    }
  }
  return [];
}

function updatePlay() {
  playButton.textContent = playing ? 'Pause' : 'Play';
  playButton.setAttribute('aria-pressed', String(playing));
}

async function start() {
  const sheets = await Promise.all(
    manifest.characters.map((character) =>
      loadCharacterSpritesheet({
        characterKey: character.id,
        textureUrl: character.textureUrl,
        spritesheetData: character.spritesheetData,
      }),
    ),
  );
  const app = new PIXI.Application({
    width: host.clientWidth,
    height: host.clientHeight,
    antialias: false,
    backgroundColor: 0x556a35,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  });
  host.appendChild(app.view as HTMLCanvasElement);
  // Input belongs to the DOM host; sprites do not need Pixi hit testing.
  app.stage.eventMode = 'none';
  app.stage.interactiveChildren = false;
  const world = new PIXI.Container();
  app.stage.addChild(world);
  // This checkout's Pixi packages have mixed DisplayObject type declarations.
  // Keep the compatibility cast at the container boundary; the real renderer is
  // exercised by the preview QA rather than changing shared dependencies here.
  const addSprite = (sprite: PIXI.Sprite | PIXI.Text) =>
    world.addChild(sprite as unknown as PIXI.DisplayObject);
  const mapTexture = await PIXI.Assets.load<PIXI.Texture>(campus.tilesetpath);
  mapTexture.baseTexture.scaleMode = PIXI.SCALE_MODES.NEAREST;
  // This campus pack is a contiguous map image followed by one collision marker row.
  addSprite(
    new PIXI.Sprite(
      new PIXI.Texture(
        mapTexture.baseTexture,
        new PIXI.Rectangle(0, 0, campus.mapwidth * tile, campus.mapheight * tile),
      ),
    ),
  );
  const groundRing = new PIXI.Graphics();
  groundRing.beginFill(0xe8c65a, 0.62).drawEllipse(0, 0, 10, 4).endFill();
  world.addChild(groundRing);
  const actors: Actor[] = sheets.map((sheet, index) => {
    const sprite = new PIXI.Sprite(sheet.animations.down[1]);
    sprite.anchor.set(0.5, 0.5);
    sprite.scale.set(displaySize / 64);
    addSprite(sprite);
    const origin = nearest({ x: 18 + (index % 7), y: 17 + Math.floor(index / 7) });
    return {
      sprite,
      point: { ...origin },
      direction: 'down',
      route: [],
      origin,
      destination: nearest({ x: origin.x + 4, y: origin.y }),
    };
  });
  const portraits = manifest.characters.map((character, index) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'look';
    card.setAttribute('aria-pressed', String(index === selected));
    card.setAttribute('aria-label', `Select ${character.label}`);
    const portrait = document.createElement('span');
    portrait.className = 'portrait';
    portrait.setAttribute('aria-hidden', 'true');
    portrait.style.backgroundImage = `url("${character.textureUrl}")`;
    const copy = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = character.label;
    const caption = document.createElement('small');
    caption.textContent = character.kind === 'student' ? 'Student preset' : 'NPC look';
    copy.append(title, caption);
    const check = document.createElement('span');
    check.className = 'check';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = index === selected ? '✓' : '';
    card.append(portrait, copy, check);
    looks.appendChild(card);
    card.addEventListener('click', () => {
      selected = index;
      [...looks.children].forEach((child, i) => {
        child.setAttribute('aria-pressed', String(i === selected));
        child.querySelector('.check')!.textContent = i === selected ? '✓' : '';
      });
      status.textContent = `${character.label} selected. Click a path to move.`;
      resize();
    });
    return portrait;
  });

  function resize() {
    app.renderer.resize(host.clientWidth, host.clientHeight);
    world.scale.set(zoom);
    world.position.set(
      host.clientWidth / 2 - (actors[selected].point.x * tile + tile / 2) * zoom,
      host.clientHeight / 2 - (actors[selected].point.y * tile + tile / 2) * zoom,
    );
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  resize();
  playButton.addEventListener('click', () => {
    playing = !playing;
    updatePlay();
  });
  directionButtons.forEach((button) =>
    button.addEventListener('click', () => {
      direction = button.dataset.direction as Direction;
      mode = 'pose';
      actors.forEach((actor) => {
        actor.route = [];
        actor.direction = direction;
      });
      directionButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      status.textContent = `${button.textContent} view · ${displaySize} px sprite box`;
    }),
  );
  document.querySelector<HTMLSelectElement>('#size')!.addEventListener('change', (event) => {
    displaySize = Number((event.target as HTMLSelectElement).value);
    actors.forEach((actor) => actor.sprite.scale.set(displaySize / 64));
    status.textContent = `Style B looks: ${displaySize} px.`;
  });
  document.querySelector<HTMLSelectElement>('#zoom')!.addEventListener('change', (event) => {
    zoom = Number((event.target as HTMLSelectElement).value);
    resize();
  });
  document.querySelector<HTMLButtonElement>('#loop')!.addEventListener('click', () => {
    mode = 'loop';
    playing = true;
    updatePlay();
    actors.forEach((actor) => {
      actor.route = path(actor.point, actor.destination);
    });
    status.textContent = 'Walking on campus paths · 0.75 tiles per second';
  });
  function moveTo(target: Point) {
    mode = 'click';
    playing = true;
    updatePlay();
    actors.forEach((actor, i) => {
      if (i !== selected) actor.route = [];
    });
    actors[selected].route = path(actors[selected].point, target);
    status.textContent = actors[selected].route.length
      ? 'Walking to the selected path…'
      : 'Already here, or no reachable path.';
  }
  host.addEventListener('click', (event) => {
    const rect = host.getBoundingClientRect();
    const point = world.toLocal(
      new PIXI.Point(event.clientX - rect.left, event.clientY - rect.top),
    );
    moveTo({ x: Math.floor(point.x / tile), y: Math.floor(point.y / tile) });
    host.focus();
  });
  host.addEventListener('keydown', (event) => {
    const delta: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    if (!delta[event.key]) return;
    event.preventDefault();
    const actor = actors[selected];
    moveTo({
      x: Math.round(actor.point.x) + delta[event.key].x,
      y: Math.round(actor.point.y) + delta[event.key].y,
    });
  });

  const bubble = new PIXI.Text('', {
    fontSize: 16,
    fontFamily: 'Apple Color Emoji, Segoe UI Emoji, sans-serif',
  });
  bubble.anchor.set(0.5, 1);
  addSprite(bubble);
  document.querySelector<HTMLSelectElement>('#emoji')!.addEventListener('change', (event) => {
    previewEmoji = (event.target as HTMLSelectElement).value;
  });
  document.querySelector<HTMLSelectElement>('#collection')!.addEventListener('change', (event) => {
    const kind = (event.target as HTMLSelectElement).value;
    [...looks.children].forEach(
      (card, i) =>
        ((card as HTMLElement).hidden = kind !== 'all' && manifest.characters[i].kind !== kind),
    );
  });
  app.ticker.add(() => {
    const dt = Math.min(app.ticker.deltaMS, 50);
    if (playing) elapsed += dt;
    const phase = playing ? sequence[Math.floor(elapsed / 160) % sequence.length] : 1;
    if (phase !== lastPhase) {
      frameChanges++;
      lastPhase = phase;
    }
    const row = ['down', 'left', 'right', 'up'].indexOf(direction);
    portraits.forEach((portrait) => {
      const size = portrait.clientWidth;
      portrait.style.backgroundPosition = `${-phase * size}px ${-row * size}px`;
    });
    actors.forEach((actor, index) => {
      const moving = playing && actor.route.length > 0;
      if (moving) {
        const next = actor.route[0];
        const dx = next.x - actor.point.x;
        const dy = next.y - actor.point.y;
        const distance = Math.hypot(dx, dy);
        const step = (0.75 * dt) / 1000;
        actor.direction =
          Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
        if (distance <= step) {
          actor.point = { ...next };
          actor.route.shift();
        } else {
          actor.point.x += (dx / distance) * step;
          actor.point.y += (dy / distance) * step;
        }
        if (actor.route.length === 0 && mode === 'loop') {
          const target =
            Math.hypot(actor.point.x - actor.origin.x, actor.point.y - actor.origin.y) < 0.1
              ? actor.destination
              : actor.origin;
          actor.route = path(actor.point, target);
        }
      }
      const actorPhase = playing && (moving || mode === 'pose') ? phase : 1;
      actor.sprite.texture = sheets[index].animations[actor.direction][actorPhase];
      actor.sprite.position.set(
        actor.point.x * tile + tile / 2,
        actor.point.y * tile + tile / 2 + 16 - (28 * displaySize) / 64,
      );
    });
    bubble.text = previewEmoji;
    bubble.position.set(actors[selected].sprite.x, actors[selected].sprite.y + 12 - displaySize);
    bubble.visible = Boolean(previewEmoji);
    groundRing.position.set(
      actors[selected].sprite.x,
      actors[selected].sprite.y + displaySize * 0.42,
    );
    (window as any).__characterPreviewState = {
      ready: true,
      playing,
      phase,
      frameChanges,
      direction,
      mode,
      selected,
      displaySize,
      emoji: previewEmoji,
      zoom,
      mapVersion: 'pku_core_map_v2',
      tileSize: tile,
      errors,
      actors: actors.map((a, i) => ({
        id: manifest.characters[i].id,
        x: a.point.x,
        y: a.point.y,
        direction: a.direction,
        remainingSteps: a.route.length,
        textureValid: a.sprite.texture.valid,
        textureWidth: a.sprite.texture.width,
        renderedWidth: a.sprite.width,
        renderedHeight: a.sprite.height,
      })),
      assets: manifest.characters.map((c) => ({
        id: c.id,
        frameCount: Object.keys(c.spritesheetData.frames).length,
      })),
    };
  });
  updatePlay();
  status.textContent = 'Ready · 21 looks · 40 px · selected: Plum president';
  window.addEventListener(
    'pagehide',
    () => {
      resizeObserver.disconnect();
      app.destroy(true, { children: true });
    },
    { once: true },
  );
}

void start().catch((error) => {
  errors.push(String(error));
  status.textContent = `Could not load the preview: ${String(error)}`;
  (window as any).__characterPreviewState = { ready: false, errors };
  console.error(error);
});
