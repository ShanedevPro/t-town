import { jest } from '@jest/globals';
import {
  cancelPointerTapsForCamera,
  createPointerTap,
  observePointerTap,
  type TapPointer,
} from './pointerTap';

const point = (x = 100, y = 100, pointerId = 1): TapPointer => ({
  clientX: x,
  clientY: y,
  pointerId,
  button: 0,
  isPrimary: true,
});

const interaction = () => {
  const tap = createPointerTap();
  const activate = jest.fn();
  return {
    tap,
    activate,
    release(event: TapPointer) {
      if (tap.up(event)) activate();
    },
  };
};

test('pressing an entity waits for a matching release and activates exactly once', () => {
  const entity = interaction();
  entity.tap.down(point());
  expect(entity.activate).not.toHaveBeenCalled();
  entity.release(point(106, 108));
  entity.release(point(106, 108));
  expect(entity.activate).toHaveBeenCalledTimes(1);
});

test.each([
  [110.01, 100],
  [100, 110.01],
  [108, 108],
])('a release beyond ten screen pixels never activates (%s, %s)', (x, y) => {
  const entity = interaction();
  entity.tap.down(point());
  entity.release(point(x, y));
  expect(entity.activate).not.toHaveBeenCalled();
});

test('a camera pan returning to its press location cannot trigger an entity action', () => {
  const entity = interaction();
  entity.tap.down(point());
  entity.tap.move(point(135, 115));
  entity.tap.move(point(101, 101));
  entity.release(point());
  expect(entity.activate).not.toHaveBeenCalled();
  // Cancellation belongs to that gesture; a genuinely new tap still works.
  entity.tap.down(point());
  entity.release(point());
  expect(entity.activate).toHaveBeenCalledTimes(1);
});

test('native movement outside an entity hit area still cancels a returning drag', () => {
  const entity = interaction();
  entity.tap.down(point());
  // The same move method is registered on document in capture phase by usePointerTap.
  entity.tap.move(point(200, 100));
  entity.release(point());
  expect(entity.activate).not.toHaveBeenCalled();
});

test('an entity release over the map cannot navigate without a map press', () => {
  const entity = interaction();
  const map = interaction();
  entity.tap.down(point());
  entity.tap.move(point(200, 100));
  entity.tap.cancel(point(200, 100)); // entity pointerupoutside
  map.release(point(200, 100));
  expect(entity.activate).not.toHaveBeenCalled();
  expect(map.activate).not.toHaveBeenCalled();
  map.tap.down(point(200, 100));
  map.release(point(200, 100));
  expect(map.activate).toHaveBeenCalledTimes(1);
});

test('a map press released over an entity triggers neither entity nor map navigation', () => {
  const map = interaction();
  const entity = interaction();
  map.tap.down(point());
  entity.release(point(101, 100));
  map.tap.cancel(point(101, 100)); // map pointerupoutside
  map.release(point(101, 100));
  expect(entity.activate).not.toHaveBeenCalled();
  expect(map.activate).not.toHaveBeenCalled();
});

test.each(['outside release', 'pointer cancellation', 'window blur'])(
  '%s invalidates the old press even when a later release is close',
  (reason) => {
    const entity = interaction();
    entity.tap.down(point());
    if (reason === 'window blur') entity.tap.cancel();
    else entity.tap.cancel(point());
    entity.release(point());
    expect(entity.activate).not.toHaveBeenCalled();
  },
);

test('a mismatched pointer cannot activate or leave a reusable stale press', () => {
  const entity = interaction();
  entity.tap.down(point());
  entity.release(point(100, 100, 2));
  entity.release(point());
  expect(entity.activate).not.toHaveBeenCalled();
});

test('another touch cancels the first tap and a nonprimary touch cannot activate', () => {
  const entity = interaction();
  entity.tap.down(point());
  entity.tap.otherPointerDown(point(100, 100, 2));
  entity.release(point());
  entity.tap.down({ ...point(100, 100, 2), isPrimary: false });
  entity.release({ ...point(100, 100, 2), isPrimary: false });
  expect(entity.activate).not.toHaveBeenCalled();
});

test('a primary Pixi TouchEvent press can finish when touchend reports isPrimary=false', () => {
  const entity = interaction();
  // Pixi7 normalizes isPrimary from touches.length===1 && type===touchstart.
  entity.tap.down({ ...point(), isPrimary: true });
  entity.release({ ...point(), isPrimary: false });
  expect(entity.activate).toHaveBeenCalledTimes(1);
});

test('a second press cannot replace an unfinished gesture and turn a pinch into a tap', () => {
  const entity = interaction();
  entity.tap.down(point());
  entity.tap.down(point(100, 100, 2));
  entity.release(point(100, 100, 2));
  entity.release(point());
  expect(entity.activate).not.toHaveBeenCalled();
});

test('cancelling another pointer does not cancel a valid unrelated tap', () => {
  const entity = interaction();
  entity.tap.down(point());
  entity.tap.cancel(point(100, 100, 2));
  entity.release(point());
  expect(entity.activate).toHaveBeenCalledTimes(1);
});

test('screen distance uses CSS client coordinates regardless of camera zoom or world positions', () => {
  const entity = interaction();
  const down = { ...point(), screenX: 200, screenY: 200, global: { x: 400, y: 400 } };
  entity.tap.down(down);
  const up = { ...point(105, 100), screenX: 240, screenY: 200 };
  entity.release(up);
  expect(entity.activate).toHaveBeenCalledTimes(1);
});

test('the original coordinates survive Pixi event object reuse', () => {
  const entity = interaction();
  const event = point();
  entity.tap.down(event);
  event.clientX += 30;
  entity.release(event);
  expect(entity.activate).not.toHaveBeenCalled();
});

test.each(['down', 'move', 'up'] as const)(
  '%s with invalid coordinates cannot activate',
  (phase) => {
    const entity = interaction();
    const invalid = { ...point(), clientX: Number.NaN };
    entity.tap.down(phase === 'down' ? invalid : point());
    if (phase === 'move') entity.tap.move(invalid);
    entity.release(phase === 'up' ? invalid : point());
    expect(entity.activate).not.toHaveBeenCalled();
  },
);

test('right-click presses and a changed release button never activate', () => {
  const entity = interaction();
  entity.tap.down({ ...point(), button: 2 });
  entity.release({ ...point(), button: 2 });
  entity.tap.down(point());
  entity.release({ ...point(), button: 2 });
  expect(entity.activate).not.toHaveBeenCalled();
});

test('tracking a gesture leaves propagation available to the viewport camera', () => {
  const tap = createPointerTap();
  const event = { ...point(), stopPropagation: jest.fn(), preventDefault: jest.fn() };
  tap.down(event);
  tap.move({ ...event, clientX: 140 });
  expect(tap.up(event)).toBe(false);
  expect(event.stopPropagation).not.toHaveBeenCalled();
  expect(event.preventDefault).not.toHaveBeenCalled();
});

const nativePointer = (type: string, value = point()) => Object.assign(new Event(type), value);

test('native movement outside the Pixi target cancels its returning drag without consuming events', () => {
  const entity = interaction();
  const document = new EventTarget();
  const window = new EventTarget();
  const cleanup = observePointerTap(entity.tap, document, window);
  const viewportMove = jest.fn();
  document.addEventListener('pointermove', viewportMove);
  entity.tap.down(point());
  const move = nativePointer('pointermove', point(160, 100));
  document.dispatchEvent(move);
  entity.release(point());
  expect(entity.activate).not.toHaveBeenCalled();
  expect(viewportMove).toHaveBeenCalledTimes(1);
  expect(move.defaultPrevented).toBe(false);
  cleanup();
});

test.each(['pointercancel', 'pointerup', 'second-touch', 'blur'])(
  'native %s clears a pending press even when Pixi cannot deliver its entity event',
  (kind) => {
    const entity = interaction();
    const document = new EventTarget();
    const window = new EventTarget();
    const cleanup = observePointerTap(entity.tap, document, window);
    entity.tap.down(point());
    if (kind === 'blur') window.dispatchEvent(new Event('blur'));
    else if (kind === 'second-touch')
      document.dispatchEvent(nativePointer('pointerdown', point(100, 100, 2)));
    else document.dispatchEvent(nativePointer(kind));
    entity.release(point());
    expect(entity.activate).not.toHaveBeenCalled();
    cleanup();
  },
);

test('observer cleanup clears the pending gesture and removes every native listener', () => {
  const entity = interaction();
  const document = new EventTarget();
  const window = new EventTarget();
  const cleanup = observePointerTap(entity.tap, document, window);
  entity.tap.down(point());
  cleanup();
  entity.release(point());
  expect(entity.activate).not.toHaveBeenCalled();
  entity.tap.down(point());
  document.dispatchEvent(nativePointer('pointerdown', point(100, 100, 2)));
  document.dispatchEvent(nativePointer('pointermove', point(160, 100)));
  document.dispatchEvent(nativePointer('pointercancel'));
  document.dispatchEvent(nativePointer('pointerup'));
  window.dispatchEvent(new Event('blur'));
  cancelPointerTapsForCamera(document);
  entity.release(point());
  expect(entity.activate).toHaveBeenCalledTimes(1);
});

test('a viewport pan below the ten-pixel tolerance cancels both entity and map taps', () => {
  const entity = interaction();
  const map = interaction();
  const document = new EventTarget();
  const window = new EventTarget();
  const cleanEntity = observePointerTap(entity.tap, document, window);
  const cleanMap = observePointerTap(map.tap, document, window);
  entity.tap.down(point());
  map.tap.down(point());
  document.dispatchEvent(nativePointer('pointermove', point(106, 100)));
  // The existing viewport starts dragging at five pixels; it emits this cancellation.
  cancelPointerTapsForCamera(document);
  entity.release(point(106, 100));
  map.release(point(106, 100));
  expect(entity.activate).not.toHaveBeenCalled();
  expect(map.activate).not.toHaveBeenCalled();
  cleanEntity();
  cleanMap();
});
