import { jest } from '@jest/globals';

let imageUrl = '';
jest.unstable_mockModule('./story', () => ({
  introAsset: (file: string) => file,
  introImage: () => imageUrl,
  introCopy: {},
}));
jest.unstable_mockModule('./progress', () => ({
  readIntroProgress: () => null,
  saveIntroProgress: () => undefined,
}));
const { prepareIntroOpening } = await import('./EntryIntro');
const decode = jest.fn<() => Promise<void>>();
const originalGlobals = Object.fromEntries(
  ['Image', 'window', 'navigator'].map((name) => [
    name,
    Object.getOwnPropertyDescriptor(globalThis, name),
  ]),
);
let imageNumber = 0;

beforeAll(() => {
  Object.defineProperties(globalThis, {
    Image: {
      configurable: true,
      value: class {
        src = '';
        decode() {
          return decode();
        }
      },
    },
    window: { configurable: true, value: { matchMedia: () => ({ matches: false }) } },
    navigator: { configurable: true, value: { userAgent: 'Desktop test' } },
  });
});
beforeEach(() => {
  jest.useFakeTimers();
  decode.mockReset();
  imageUrl = `opening-${++imageNumber}.webp`;
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  for (const [name, descriptor] of Object.entries(originalGlobals)) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

test('normal decoded opening remains cached and clears its deadline', async () => {
  decode.mockResolvedValue(undefined);
  await prepareIntroOpening();
  await prepareIntroOpening();
  expect(decode).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});

test('never-settling decode releases entry at five seconds and permits a new load', async () => {
  decode.mockImplementationOnce(() => new Promise<void>(() => undefined));
  let released = false;
  const warming = prepareIntroOpening().then(() => {
    released = true;
  });
  await jest.advanceTimersByTimeAsync(4999);
  expect(released).toBe(false);
  await jest.advanceTimersByTimeAsync(1);
  await warming;
  expect(released).toBe(true);
  decode.mockResolvedValue(undefined);
  await prepareIntroOpening();
  expect(decode).toHaveBeenCalledTimes(2);
  expect(jest.getTimerCount()).toBe(0);
});

test('rejected preload keeps the existing catch-and-continue behavior', async () => {
  decode.mockRejectedValueOnce(new Error('Image unavailable'));
  const continued = jest.fn();
  await prepareIntroOpening()
    .catch(() => undefined)
    .then(continued);
  expect(continued).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
  decode.mockResolvedValue(undefined);
  await prepareIntroOpening();
  expect(decode).toHaveBeenCalledTimes(2);
});

test('late failure of an expired warmup cannot evict its replacement', async () => {
  let rejectOld!: (error: Error) => void;
  let finishNew!: () => void;
  decode.mockImplementationOnce(
    () =>
      new Promise<void>((_, reject) => {
        rejectOld = reject;
      }),
  );
  const old = prepareIntroOpening();
  await jest.advanceTimersByTimeAsync(5000);
  await old;
  decode.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finishNew = resolve;
      }),
  );
  const replacement = prepareIntroOpening();
  rejectOld(new Error('Late old failure'));
  await jest.advanceTimersByTimeAsync(0);
  const concurrent = prepareIntroOpening();
  expect(decode).toHaveBeenCalledTimes(2);
  finishNew();
  await Promise.all([replacement, concurrent]);
  await prepareIntroOpening();
  expect(decode).toHaveBeenCalledTimes(2);
  expect(jest.getTimerCount()).toBe(0);
});
