import { jest } from '@jest/globals';
import { getSponsorMinuteBucket, startSponsorMinuteTicker } from './sponsorClock';

describe('sponsor schedule clock', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  test('changes the reactive bucket exactly at minute boundaries and keeps ticking', () => {
    jest.useFakeTimers();
    jest.setSystemTime(Date.UTC(2026, 7, 2, 12, 34, 45));
    const onBucket = jest.fn();
    const stop = startSponsorMinuteTicker(onBucket);

    jest.advanceTimersByTime(14_999);
    expect(onBucket).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onBucket).toHaveBeenLastCalledWith(
      getSponsorMinuteBucket(Date.UTC(2026, 7, 2, 12, 35, 0)),
    );

    jest.advanceTimersByTime(60_000);
    expect(onBucket).toHaveBeenLastCalledWith(
      getSponsorMinuteBucket(Date.UTC(2026, 7, 2, 12, 36, 0)),
    );

    stop();
    jest.advanceTimersByTime(60_000);
    expect(onBucket).toHaveBeenCalledTimes(2);
  });
});
