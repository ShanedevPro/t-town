import { jest } from '@jest/globals';
import { fadeEntryElement } from './entryTransition';

function fixture() {
  let finish!: () => void;
  let fail!: (error: Error) => void;
  const animation = {
    finished: new Promise<void>((resolve, reject) => {
      finish = resolve;
      fail = reject;
    }),
    cancel: jest.fn(),
  };
  const style = { opacity: '' };
  const animate = jest.fn(() => animation);
  const element = { style, animate } as unknown as HTMLElement;
  return { element, style, animate, animation, finish, fail };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('normal completion preserves fade options and clears the fallback timer', async () => {
  const f = fixture();
  const controller = new AbortController();
  const fade = fadeEntryElement(f.element, 1, 0, 500, controller.signal);
  expect(f.animate).toHaveBeenCalledWith([{ opacity: 1 }, { opacity: 0 }], {
    duration: 500,
    easing: 'ease-in-out',
    fill: 'forwards',
  });
  f.finish();
  await fade;
  expect(f.style.opacity).toBe('0');
  expect(f.animation.cancel).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
  controller.abort();
  expect(f.animation.cancel).toHaveBeenCalledTimes(1);
});

test.each([
  [500, 1, 0],
  [900, 0, 1],
  [0, 1, 0],
  [120, 0, 1],
])('a stalled %ims fade falls through only at its bounded deadline', async (duration, from, to) => {
  const f = fixture();
  let completed = false;
  const fade = fadeEntryElement(f.element, from, to, duration, new AbortController().signal).then(
    () => {
      completed = true;
    },
  );
  await jest.advanceTimersByTimeAsync(duration + 249);
  expect(completed).toBe(false);
  expect(f.style.opacity).toBe('');
  await jest.advanceTimersByTimeAsync(1);
  await fade;
  expect(completed).toBe(true);
  expect(f.style.opacity).toBe(String(to));
  expect(f.animation.cancel).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});

test('abort releases a stalled animation even when cancel does not settle finished', async () => {
  const f = fixture();
  const controller = new AbortController();
  const fade = fadeEntryElement(f.element, 1, 0, 500, controller.signal);
  const rejected = expect(fade).rejects.toMatchObject({ name: 'AbortError' });
  controller.abort();
  await rejected;
  expect(f.style.opacity).toBe('');
  expect(f.animation.cancel).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});

test('an old cancelled fade cannot change styles after a replacement finishes', async () => {
  const old = fixture();
  const controller = new AbortController();
  const cancelled = fadeEntryElement(old.element, 1, 0, 500, controller.signal).catch(
    () => undefined,
  );
  controller.abort();
  await cancelled;
  const replacement = fixture();
  const newerElement = { style: old.style, animate: replacement.animate } as unknown as HTMLElement;
  const newer = fadeEntryElement(newerElement, 0, 1, 900, new AbortController().signal);
  replacement.finish();
  await newer;
  old.finish();
  await jest.advanceTimersByTimeAsync(2000);
  expect(old.style.opacity).toBe('1');
  expect(jest.getTimerCount()).toBe(0);
});

test('late rejection after timeout is handled and cannot alter the fallback end state', async () => {
  const f = fixture();
  const fade = fadeEntryElement(f.element, 0, 1, 900, new AbortController().signal);
  await jest.advanceTimersByTimeAsync(1150);
  await fade;
  f.fail(new Error('Late animation failure'));
  await jest.advanceTimersByTimeAsync(0);
  expect(f.style.opacity).toBe('1');
  expect(jest.getTimerCount()).toBe(0);
});

test('animation rejection preserves recovery and removes its deadline', async () => {
  const f = fixture();
  const error = new Error('Animation failed');
  const fade = fadeEntryElement(f.element, 1, 0, 500, new AbortController().signal);
  const rejected = expect(fade).rejects.toBe(error);
  f.fail(error);
  await rejected;
  expect(f.style.opacity).toBe('');
  expect(f.animation.cancel).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});

test('an already aborted operation never starts an animation', async () => {
  const f = fixture();
  const controller = new AbortController();
  controller.abort();
  await expect(fadeEntryElement(f.element, 1, 0, 500, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
  expect(f.animate).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
});

test('aborting a completed fade cannot interrupt the next operation', async () => {
  const f = fixture();
  const controller = new AbortController();
  const done = fadeEntryElement(f.element, 1, 0, 500, controller.signal);
  f.finish();
  await done;
  const next = fixture();
  const running = fadeEntryElement(next.element, 0, 1, 900, new AbortController().signal);
  controller.abort();
  expect(next.animation.cancel).not.toHaveBeenCalled();
  next.finish();
  await running;
  expect(next.style.opacity).toBe('1');
  expect(jest.getTimerCount()).toBe(0);
});
