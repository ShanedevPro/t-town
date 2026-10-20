import { jest } from '@jest/globals';
import { getSponsorMinuteBucket, startSponsorMinuteTicker } from './sponsorClock';

describe('sponsor clock visibility behavior', () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  let documentStub: EventTarget & { visibilityState: string };
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(15_000);
    documentStub = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    Object.defineProperty(globalThis, 'document', { configurable: true, value: documentStub });
  });
  afterEach(() => {
    jest.useRealTimers();
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  });
  const visibility = (state: string) => {
    documentStub.visibilityState = state;
    documentStub.dispatchEvent(new Event('visibilitychange'));
  };
  test('hidden tabs do no minute work; resume uses current bucket and next absolute boundary', () => {
    const callback = jest.fn();
    const stop = startSponsorMinuteTicker(callback);
    visibility('hidden');
    jest.advanceTimersByTime(180_000);
    expect(callback).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
    visibility('visible');
    expect(callback).toHaveBeenLastCalledWith(getSponsorMinuteBucket(195_000));
    jest.advanceTimersByTime(44_999);
    expect(callback).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(callback).toHaveBeenLastCalledWith(4);
    stop();
    visibility('hidden');
    visibility('visible');
    jest.advanceTimersByTime(120_000);
    expect(callback).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });
  test('initially hidden tabs schedule only on visibility, without duplicate wake timers', () => {
    visibility('hidden');
    const callback = jest.fn();
    const stop = startSponsorMinuteTicker(callback);
    expect(jest.getTimerCount()).toBe(0);
    visibility('visible');
    visibility('visible');
    expect(jest.getTimerCount()).toBe(1);
    stop();
    expect(jest.getTimerCount()).toBe(0);
  });
});
