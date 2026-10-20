import { jest } from '@jest/globals';
import {
  applyEngineUpdate,
  consumeLifecycleWriteQuota,
  consumeMovementWriteQuota,
  engineInsertInput,
  engineInsertOrReplacePendingMovement,
  engineInsertOrReturnPendingLifecycleInput,
  LIFECYCLE_WRITE_DAILY_LIMIT,
  LIFECYCLE_WRITE_WINDOW_LIMIT,
  LIFECYCLE_WRITE_WINDOW_MS,
  mergeEngineUpdateForReplace,
  MOVEMENT_WRITE_DAILY_LIMIT,
  MOVEMENT_WRITE_WINDOW_LIMIT,
  MOVEMENT_WRITE_WINDOW_MS,
  movementArgsForEngine,
} from './abstractGame';

describe('engineInsertInput', () => {
  test('allocates input order from the inserted input document without reading shared input state', async () => {
    const engineId = 'engine-id' as any;
    const inputId = 'input-id' as any;
    const ctx = {
      db: {
        query: jest.fn(() => {
          throw new Error('engineInsertInput should not query shared input state');
        }),
        get: jest.fn(async () => ({ _id: inputId, _creationTime: 1234 })),
        patch: jest.fn(async () => undefined),
        insert: jest.fn(async () => inputId),
      },
    } as any;

    await expect(engineInsertInput(ctx, engineId, 'join', { ok: true })).resolves.toBe(inputId);

    expect(ctx.db.insert).toHaveBeenCalledWith('inputs', {
      engineId,
      number: expect.any(Number),
      name: 'join',
      args: { ok: true },
      received: expect.any(Number),
    });
    expect(ctx.db.get).toHaveBeenCalledWith(inputId);
    expect(ctx.db.patch).toHaveBeenCalledWith(inputId, { number: 1234 });
    expect(ctx.db.query).not.toHaveBeenCalled();
  });
});

describe('engineInsertOrReturnPendingLifecycleInput', () => {
  function queryBuilder(result: unknown) {
    const first = jest.fn(async () => result);
    const filter = jest.fn(() => ({ first }));
    const order = jest.fn(() => ({ filter }));
    return { first, withIndex: jest.fn(() => ({ order })) };
  }

  test.each(['join', 'leave', 'touchPresence'] as const)(
    'returns the existing pending %s input without consuming quota or inserting',
    async (name) => {
      const pending = { _id: `${name}-pending` } as any;
      const inputQuery = queryBuilder(pending);
      const insert = jest.fn(async () => 'unexpected');
      const ctx = {
        db: { query: jest.fn(() => ({ withIndex: inputQuery.withIndex })), insert },
      } as any;

      await expect(
        engineInsertOrReturnPendingLifecycleInput(
          ctx,
          'engine-id' as any,
          name,
          { playerId: 'p:1' },
          'user_123',
          'thu_town',
        ),
      ).resolves.toEqual({ inputId: pending._id, status: 'pending' });
      expect(insert).not.toHaveBeenCalled();
      expect(ctx.db.query).toHaveBeenCalledTimes(1);
    },
  );

  test('inserts one legitimate lifecycle input after reserving quota', async () => {
    const inputQuery = queryBuilder(null);
    const quotaUnique = jest.fn(async () => null);
    const query = jest.fn((table: string) =>
      table === 'inputs'
        ? { withIndex: inputQuery.withIndex }
        : { withIndex: jest.fn(() => ({ unique: quotaUnique })) },
    );
    const insert = jest.fn(async (table: string) =>
      table === 'campusUserDailyQuotas' ? 'quota-id' : 'input-id',
    );
    const patch = jest.fn(async () => undefined);
    const get = jest.fn(async () => ({ _id: 'input-id', _creationTime: 1234 }));
    const ctx = { db: { query, insert, patch, get } } as any;

    await expect(
      engineInsertOrReturnPendingLifecycleInput(
        ctx,
        'engine-id' as any,
        'leave',
        { playerId: 'p:1' },
        'user_123',
        'thu_town',
      ),
    ).resolves.toEqual({ inputId: 'input-id', status: 'inserted' });
    expect(insert).toHaveBeenCalledWith(
      'inputs',
      expect.objectContaining({
        engineId: 'engine-id',
        name: 'leave',
        ownerTokenIdentifier: 'user_123',
      }),
    );
  });
});

describe('engineInsertOrReplacePendingMovement', () => {
  test('replaces the latest unprocessed movement instead of growing the durable queue', async () => {
    const pending = { _id: 'pending-input' } as any;
    const first = jest.fn(async () => pending);
    const filter = jest.fn(() => ({ first }));
    const order = jest.fn(() => ({ filter }));
    const withIndex = jest.fn((_name: unknown, builder: (q: any) => unknown) => {
      const q: any = {};
      q.eq = jest.fn(() => q);
      builder(q);
      return { order };
    });
    const patch = jest.fn(async () => undefined);
    const insert = jest.fn(async () => 'quota-id');
    const query = jest.fn((table: string) => {
      if (table === 'inputs') return { withIndex };
      return {
        withIndex: (_name: unknown, builder: (q: any) => unknown) => {
          const q: any = {};
          q.eq = jest.fn(() => q);
          builder(q);
          return { unique: jest.fn(async () => null) };
        },
      };
    });
    const ctx = { db: { query, patch, insert } } as any;

    await expect(
      engineInsertOrReplacePendingMovement(
        ctx,
        'engine-id' as any,
        { destination: { x: 4, y: 7 } },
        'user_123',
        'thu_town',
      ),
    ).resolves.toEqual({ inputId: pending._id, status: 'replaced' });

    expect(patch).toHaveBeenCalledWith(pending._id, {
      args: {
        destination: { x: 4, y: 7 },
        __ttownMovementRestartPending: true,
      },
    });
  });

  test('rate limits additional retargets while the single replacement runner is pending', async () => {
    const pending = {
      _id: 'pending-input',
      args: {
        destination: { x: 4, y: 7 },
        __ttownMovementRestartPending: true,
      },
    } as any;
    const first = jest.fn(async () => pending);
    const filter = jest.fn(() => ({ first }));
    const order = jest.fn(() => ({ filter }));
    const withIndex = jest.fn((_name: unknown, builder: (q: any) => unknown) => {
      const q: any = {};
      q.eq = jest.fn(() => q);
      builder(q);
      return { order };
    });
    const patch = jest.fn(async () => undefined);
    const ctx = { db: { query: jest.fn(() => ({ withIndex })), patch } } as any;

    await expect(
      engineInsertOrReplacePendingMovement(
        ctx,
        'engine-id' as any,
        { destination: { x: 8, y: 9 } },
        'user_123',
        'thu_town',
      ),
    ).resolves.toEqual({ inputId: pending._id, status: 'rateLimited' });

    expect(patch).not.toHaveBeenCalled();
  });

  test('does not persist a new movement after the actor write quota is exhausted', async () => {
    const now = Date.now();
    const first = jest.fn(async () => null);
    const filter = jest.fn(() => ({ first }));
    const order = jest.fn(() => ({ filter }));
    const quota = {
      _id: 'quota-id',
      issueDraftAttempts: Math.floor(now / MOVEMENT_WRITE_WINDOW_MS) * MOVEMENT_WRITE_WINDOW_MS,
      chatMessageAttempts: 0,
      lastChatMessageAt: Number(
        new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 10).replaceAll('-', ''),
      ),
      issuePublishAttempts: MOVEMENT_WRITE_DAILY_LIMIT,
    };
    const query = jest.fn((table: string) => ({
      withIndex: (_name: unknown, builder: (q: any) => unknown) => {
        const q: any = {};
        q.eq = jest.fn(() => q);
        q.field = jest.fn(() => undefined);
        builder(q);
        return table === 'inputs' ? { order } : { unique: jest.fn(async () => quota) };
      },
    }));
    const insert = jest.fn(async () => 'input-id');
    const patch = jest.fn(async () => undefined);
    const ctx = { db: { query, insert, patch } } as any;

    await expect(
      engineInsertOrReplacePendingMovement(
        ctx,
        'engine-id' as any,
        { playerId: 'p:1', destination: null },
        'user_123',
        'thu_town',
      ),
    ).resolves.toEqual({ status: 'quotaLimited' });

    expect(insert).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });

  test('removes the server-only restart marker before movement reaches the game handler', () => {
    expect(
      movementArgsForEngine({
        playerId: 'player:1',
        destination: { x: 4, y: 7 },
        __ttownMovementRestartPending: true,
      }),
    ).toEqual({
      playerId: 'player:1',
      destination: { x: 4, y: 7 },
    });
  });
});

describe('consumeMovementWriteQuota', () => {
  function createQuotaContext(quota: any) {
    const unique = jest.fn(async () => quota);
    const query = jest.fn(() => ({
      withIndex: (_name: unknown, builder: (q: any) => unknown) => {
        const q: any = {};
        q.eq = jest.fn(() => q);
        builder(q);
        return { unique };
      },
    }));
    const insert = jest.fn(async () => 'quota-id');
    const patch = jest.fn(async () => undefined);
    return { ctx: { db: { query, insert, patch } } as any, insert, patch };
  }

  test('creates one schema-compatible movement quota row', async () => {
    const now = Date.UTC(2026, 7, 28, 9, 30, 5);
    const { ctx, insert } = createQuotaContext(null);

    await expect(consumeMovementWriteQuota(ctx, 'thu_town', 'user_123', now)).resolves.toBe(true);
    expect(insert).toHaveBeenCalledWith('campusUserDailyQuotas', {
      universityId: 'thu_town',
      tokenIdentifier: 'user_123',
      dateKey: '__movement__',
      issuePublishAttempts: 1,
      issueDraftAttempts: Math.floor(now / MOVEMENT_WRITE_WINDOW_MS) * MOVEMENT_WRITE_WINDOW_MS,
      chatMessageAttempts: 1,
      lastChatMessageAt: 20260828,
      createdAt: now,
      updatedAt: now,
    });
  });

  test.each([
    { windowCount: MOVEMENT_WRITE_WINDOW_LIMIT, dailyCount: 1 },
    { windowCount: 1, dailyCount: MOVEMENT_WRITE_DAILY_LIMIT },
  ])('rejects writes at a movement limit', async (counts) => {
    const now = Date.UTC(2026, 7, 28, 9, 30, 5);
    const { ctx, insert, patch } = createQuotaContext({
      _id: 'quota-id',
      issueDraftAttempts: Math.floor(now / MOVEMENT_WRITE_WINDOW_MS) * MOVEMENT_WRITE_WINDOW_MS,
      chatMessageAttempts: counts.windowCount,
      lastChatMessageAt: 20260828,
      issuePublishAttempts: counts.dailyCount,
    });

    await expect(consumeMovementWriteQuota(ctx, 'thu_town', 'user_123', now)).resolves.toBe(false);
    expect(insert).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });

  test('resets short and daily windows in the fixed row', async () => {
    const sameDay = Date.UTC(2026, 7, 28, 9, 30, 20);
    const sameDayContext = createQuotaContext({
      _id: 'quota-id',
      issueDraftAttempts: sameDay - MOVEMENT_WRITE_WINDOW_MS,
      chatMessageAttempts: MOVEMENT_WRITE_WINDOW_LIMIT,
      lastChatMessageAt: 20260828,
      issuePublishAttempts: 41,
    });
    await expect(
      consumeMovementWriteQuota(sameDayContext.ctx, 'thu_town', 'user_123', sameDay),
    ).resolves.toBe(true);
    expect(sameDayContext.patch).toHaveBeenCalledWith(
      'quota-id',
      expect.objectContaining({
        issuePublishAttempts: 42,
        issueDraftAttempts: sameDay,
        chatMessageAttempts: 1,
        lastChatMessageAt: 20260828,
      }),
    );

    const nextDay = Date.UTC(2026, 7, 29, 1, 0, 0);
    const nextDayContext = createQuotaContext({
      _id: 'quota-id',
      issueDraftAttempts: sameDay,
      chatMessageAttempts: MOVEMENT_WRITE_WINDOW_LIMIT,
      lastChatMessageAt: 20260828,
      issuePublishAttempts: MOVEMENT_WRITE_DAILY_LIMIT,
    });
    await expect(
      consumeMovementWriteQuota(nextDayContext.ctx, 'thu_town', 'user_123', nextDay),
    ).resolves.toBe(true);
    expect(nextDayContext.patch).toHaveBeenCalledWith(
      'quota-id',
      expect.objectContaining({
        issuePublishAttempts: 1,
        chatMessageAttempts: 1,
        lastChatMessageAt: 20260829,
      }),
    );
  });
});

describe('consumeLifecycleWriteQuota', () => {
  function createQuotaContext(quota: any) {
    const unique = jest.fn(async () => quota);
    const query = jest.fn(() => ({
      withIndex: (_name: unknown, builder: (q: any) => unknown) => {
        const q: any = {};
        q.eq = jest.fn(() => q);
        builder(q);
        return { unique };
      },
    }));
    const insert = jest.fn(async () => 'quota-id');
    const patch = jest.fn(async () => undefined);
    return { ctx: { db: { query, insert, patch } } as any, insert, patch };
  }

  test('creates one schema-compatible lifecycle quota row', async () => {
    const now = Date.UTC(2026, 7, 28, 9, 30, 5);
    const { ctx, insert } = createQuotaContext(null);

    await expect(consumeLifecycleWriteQuota(ctx, 'thu_town', 'user_123', now)).resolves.toBe(
      true,
    );
    expect(insert).toHaveBeenCalledWith('campusUserDailyQuotas', {
      universityId: 'thu_town',
      tokenIdentifier: 'user_123',
      dateKey: '__lifecycle__',
      issuePublishAttempts: 1,
      issueDraftAttempts: Math.floor(now / LIFECYCLE_WRITE_WINDOW_MS) * LIFECYCLE_WRITE_WINDOW_MS,
      chatMessageAttempts: 1,
      lastChatMessageAt: 20260828,
      createdAt: now,
      updatedAt: now,
    });
  });

  test.each([
    { windowCount: LIFECYCLE_WRITE_WINDOW_LIMIT, dailyCount: 1 },
    { windowCount: 1, dailyCount: LIFECYCLE_WRITE_DAILY_LIMIT },
  ])('rejects lifecycle writes at a hard limit', async (counts) => {
    const now = Date.UTC(2026, 7, 28, 9, 30, 5);
    const { ctx, insert, patch } = createQuotaContext({
      _id: 'quota-id',
      issueDraftAttempts:
        Math.floor(now / LIFECYCLE_WRITE_WINDOW_MS) * LIFECYCLE_WRITE_WINDOW_MS,
      chatMessageAttempts: counts.windowCount,
      lastChatMessageAt: 20260828,
      issuePublishAttempts: counts.dailyCount,
    });

    await expect(consumeLifecycleWriteQuota(ctx, 'thu_town', 'user_123', now)).resolves.toBe(
      false,
    );
    expect(insert).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });
});

describe('mergeEngineUpdateForReplace', () => {
  test('preserves the current nextInputNumber over a stale update snapshot', () => {
    expect(
      mergeEngineUpdateForReplace(
        { nextInputNumber: 9 } as any,
        { currentTime: 1000, nextInputNumber: 4 } as any,
      ),
    ).toMatchObject({
      currentTime: 1000,
      nextInputNumber: 9,
    });
  });

  test('preserves the current nextInputNumber when the update omits it', () => {
    expect(
      mergeEngineUpdateForReplace(
        { nextInputNumber: 9 } as any,
        { currentTime: 1000, nextInputNumber: undefined } as any,
      ),
    ).toMatchObject({
      currentTime: 1000,
      nextInputNumber: 9,
    });
  });
});

describe('applyEngineUpdate', () => {
  test('rejects a stale action after a movement replacement kicks the engine generation', async () => {
    const replace = jest.fn(async () => undefined);
    const ctx = {
      db: {
        get: jest.fn(async () => ({
          _id: 'engine-id',
          running: true,
          generationNumber: 8,
        })),
        replace,
      },
    } as any;

    await expect(
      applyEngineUpdate(ctx, 'engine-id' as any, {
        expectedGenerationNumber: 7,
        engine: { generationNumber: 8 } as any,
        completedInputs: [],
      }),
    ).rejects.toThrow('Generation number mismatch');
    expect(replace).not.toHaveBeenCalled();
  });

  test('preserves nextInputNumber from the stored engine during replace', async () => {
    const engineId = 'engine-id' as any;
    const storedEngine = {
      _id: engineId,
      running: true,
      generationNumber: 7,
      currentTime: 1000,
      nextInputNumber: 9,
    } as any;
    const ctx = {
      db: {
        get: jest.fn(async () => storedEngine),
        replace: jest.fn(async () => undefined),
      },
    } as any;

    await applyEngineUpdate(ctx, engineId, {
      expectedGenerationNumber: 7,
      engine: {
        generationNumber: 8,
        currentTime: 1010,
        processedInputNumber: 4,
        nextInputNumber: 4,
      } as any,
      completedInputs: [],
    });

    expect(ctx.db.replace).toHaveBeenCalledWith(
      engineId,
      expect.objectContaining({
        generationNumber: 8,
        currentTime: 1010,
        processedInputNumber: 4,
        nextInputNumber: 9,
      }),
    );
  });
});
