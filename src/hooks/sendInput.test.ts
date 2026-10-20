import { jest } from '@jest/globals';
import {
  createMovementRequestId,
  QueryWaitTimeoutError,
  queryInputOutcome,
  sendInputForOutcome,
  waitForInput,
  waitForInputOutcome,
  waitForQueryResult,
} from './sendInput';

describe('bounded Convex input waits', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  test('creates bounded unique movement request markers', () => {
    const first = createMovementRequestId();
    const second = createMovementRequestId();

    expect(first).toMatch(/^move:/);
    expect(first.length).toBeLessThanOrEqual(200);
    expect(second).not.toBe(first);
  });

  test('rejects and disposes the watcher when convergence exceeds the deadline', async () => {
    jest.useFakeTimers();
    const dispose = jest.fn();
    const watch = {
      localQueryResult: jest.fn(() => undefined),
      onUpdate: jest.fn(() => dispose),
    };

    const result = waitForQueryResult(watch as never, () => false, 15_000);
    const rejection = expect(result).rejects.toThrow(
      'Timed out waiting for the latest town state.',
    );
    await jest.advanceTimersByTimeAsync(15_000);

    await rejection;
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  test('has no implicit journey deadline when the caller omits one', async () => {
    jest.useFakeTimers();
    const queryState: { value?: string } = {};
    let notify: () => void = () => undefined;
    const dispose = jest.fn();
    const watch = {
      localQueryResult: jest.fn(() => queryState.value),
      onUpdate: jest.fn((listener: () => void) => {
        notify = listener;
        return dispose;
      }),
    };

    const result = waitForQueryResult<string>(watch as never, Boolean);
    expect(jest.getTimerCount()).toBe(0);
    queryState.value = 'ready';
    notify();

    await expect(result).resolves.toBe('ready');
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  test('preserves a structured engine error code for client classification', async () => {
    const convex = {
      watchQuery: jest.fn(() => ({
        localQueryResult: () => ({
          kind: 'error',
          message: 'Campus is full.',
          code: 'WORLD_FULL',
        }),
        onUpdate: jest.fn(),
      })),
    } as any;

    await expect(waitForInput(convex, 'input:1' as any)).rejects.toMatchObject({
      message: 'Campus is full.',
      code: 'WORLD_FULL',
    });
  });

  test('uses a typed timeout error at an explicit infrastructure boundary', async () => {
    jest.useFakeTimers();
    const watch = {
      localQueryResult: jest.fn(() => undefined),
      onUpdate: jest.fn(() => jest.fn()),
    };

    const result = waitForQueryResult(watch as never, () => false, 1_000);
    const rejection = expect(result).rejects.toBeInstanceOf(QueryWaitTimeoutError);
    await jest.advanceTimersByTimeAsync(1_000);

    await rejection;
  });

  test('returns an early completed input and disposes its watcher', async () => {
    let notify: () => void = () => undefined;
    const state: {
      status?: {
        kind: 'ok';
        value: string;
      };
    } = {};
    const dispose = jest.fn();
    const convex = {
      watchQuery: jest.fn(() => ({
        localQueryResult: jest.fn(() => state.status),
        onUpdate: jest.fn((listener: () => void) => {
          notify = listener;
          return dispose;
        }),
      })),
      query: jest.fn(),
    } as any;

    const result = waitForInputOutcome<string>(convex, 'input:early' as any, 60_000);
    state.status = { kind: 'ok', value: 'ready' };
    notify();

    await expect(result).resolves.toEqual({
      status: 'completed',
      value: 'ready',
    });
    expect(convex.query).not.toHaveBeenCalled();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  test('authoritatively returns a completion found at the deadline', async () => {
    jest.useFakeTimers();
    const dispose = jest.fn();
    const convex = {
      watchQuery: jest.fn(() => ({
        localQueryResult: jest.fn(() => undefined),
        onUpdate: jest.fn(() => dispose),
      })),
      query: jest.fn(async () => ({ kind: 'ok', value: 42 })),
    } as any;

    const result = waitForInputOutcome<number>(convex, 'input:deadline' as any, 1_000);
    await jest.advanceTimersByTimeAsync(1_000);

    await expect(result).resolves.toEqual({
      status: 'completed',
      value: 42,
    });
    expect(convex.query).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  test('returns the same input ID when the authoritative status is still pending', async () => {
    jest.useFakeTimers();
    const dispose = jest.fn();
    const convex = {
      watchQuery: jest.fn(() => ({
        localQueryResult: jest.fn(() => null),
        onUpdate: jest.fn(() => dispose),
      })),
      query: jest.fn(async () => null),
    } as any;

    const result = waitForInputOutcome(convex, 'input:pending' as any, 1_000);
    await jest.advanceTimersByTimeAsync(1_000);

    await expect(result).resolves.toEqual({
      status: 'pending',
      inputId: 'input:pending',
    });
    expect(convex.query).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  test('checks an existing input without opening another watcher', async () => {
    const convex = {
      query: jest.fn(async () => null),
      watchQuery: jest.fn(),
    } as any;

    await expect(queryInputOutcome(convex, 'input:existing' as any)).resolves.toEqual({
      status: 'pending',
      inputId: 'input:existing',
    });
    expect(convex.query).toHaveBeenCalledTimes(1);
    expect(convex.watchQuery).not.toHaveBeenCalled();
  });

  test('rechecks a pending input without submitting the mutation again', async () => {
    jest.useFakeTimers();
    const dispose = jest.fn();
    const convex = {
      mutation: jest.fn(async () => 'input:single'),
      watchQuery: jest.fn(() => ({
        localQueryResult: jest.fn(() => null),
        onUpdate: jest.fn(() => dispose),
      })),
      query: jest.fn(async () => null),
    } as any;

    const submitted = sendInputForOutcome(
      convex,
      'engine:1' as any,
      'moveTo',
      {
        playerId: 'p:1',
        destination: { x: 2, y: 3 },
      },
      1_000,
    );
    await jest.advanceTimersByTimeAsync(1_000);
    const first = await submitted;
    expect(first).toEqual({
      inputId: 'input:single',
      outcome: {
        status: 'pending',
        inputId: 'input:single',
      },
    });

    await expect(queryInputOutcome(convex, first.inputId)).resolves.toEqual({
      status: 'pending',
      inputId: 'input:single',
    });
    expect(convex.mutation).toHaveBeenCalledTimes(1);
    expect(convex.query).toHaveBeenCalledTimes(2);
  });

  test('throws a structured terminal engine error and disposes its watcher', async () => {
    let notify: () => void = () => undefined;
    const state: {
      status?: {
        kind: 'error';
        message: string;
        code: string;
      };
    } = {};
    const dispose = jest.fn();
    const convex = {
      watchQuery: jest.fn(() => ({
        localQueryResult: jest.fn(() => state.status),
        onUpdate: jest.fn((listener: () => void) => {
          notify = listener;
          return dispose;
        }),
      })),
      query: jest.fn(),
    } as any;

    const result = waitForInputOutcome(convex, 'input:error' as any, 60_000);
    state.status = {
      kind: 'error',
      message: 'Campus is full.',
      code: 'WORLD_FULL',
    };
    notify();

    await expect(result).rejects.toMatchObject({
      name: 'WorldInputProcessingError',
      message: 'Campus is full.',
      code: 'WORLD_FULL',
    });
    expect(convex.query).not.toHaveBeenCalled();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  test('propagates an authoritative query failure after disposing the watcher', async () => {
    jest.useFakeTimers();
    const dispose = jest.fn();
    const queryError = new Error('authoritative query unavailable');
    const convex = {
      watchQuery: jest.fn(() => ({
        localQueryResult: jest.fn(() => undefined),
        onUpdate: jest.fn(() => dispose),
      })),
      query: jest.fn(async () => {
        throw queryError;
      }),
    } as any;

    const result = waitForInputOutcome(convex, 'input:query-error' as any, 1_000);
    const rejection = expect(result).rejects.toBe(queryError);
    await jest.advanceTimersByTimeAsync(1_000);

    await rejection;
    expect(convex.query).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
