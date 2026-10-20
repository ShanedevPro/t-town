import { ConvexError, Infer, Value, v } from 'convex/values';
import { Doc, Id } from '../_generated/dataModel';
import type { ActionCtx, DatabaseReader, MutationCtx } from '../_generated/server';
import { getCampusDateKey } from '../campus/quotas';
import { engine } from '../engine/schema';
import { internal } from '../_generated/api';

const MOVEMENT_RESTART_PENDING = '__ttownMovementRestartPending';
export const MOVEMENT_WRITE_WINDOW_MS = 10_000;
export const MOVEMENT_WRITE_WINDOW_LIMIT = 20;
export const MOVEMENT_WRITE_DAILY_LIMIT = 2_000;
const MOVEMENT_QUOTA_ROW_KEY = '__movement__';
export const LIFECYCLE_WRITE_WINDOW_MS = 10_000;
export const LIFECYCLE_WRITE_WINDOW_LIMIT = 10;
export const LIFECYCLE_WRITE_DAILY_LIMIT = 2_000;
const LIFECYCLE_QUOTA_ROW_KEY = '__lifecycle__';

type PublicLifecycleInputName = 'join' | 'leave' | 'touchPresence';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function movementArgsForEngine(args: unknown): unknown {
  if (!isRecord(args)) {
    return args;
  }
  const { [MOVEMENT_RESTART_PENDING]: _restartPending, ...publicArgs } = args;
  return publicArgs;
}

function movementRestartPending(args: unknown) {
  return isRecord(args) && args[MOVEMENT_RESTART_PENDING] === true;
}

function movementArgsWithRestartPending(args: unknown) {
  const publicArgs = movementArgsForEngine(args);
  if (!isRecord(publicArgs)) {
    throw new Error('Movement arguments must be an object.');
  }
  return { ...publicArgs, [MOVEMENT_RESTART_PENDING]: true };
}

export abstract class AbstractGame {
  abstract tickDuration: number;
  abstract stepDuration: number;
  abstract maxTicksPerStep: number;
  abstract maxInputsPerStep: number;

  constructor(public engine: Doc<'engines'>) {}

  abstract handleInput(now: number, name: string, args: object): Value;
  abstract tick(now: number): void;

  // Optional callback at the beginning of each step.
  beginStep(now: number) {}
  abstract saveStep(ctx: ActionCtx, engineUpdate: EngineUpdate): Promise<void>;

  async runStep(ctx: ActionCtx, now: number) {
    const inputs = await ctx.runQuery(internal.engine.inputQueries.loadInputs, {
      engineId: this.engine._id,
      processedInputNumber: this.engine.processedInputNumber,
      max: this.maxInputsPerStep,
    });

    const lastStepTs = this.engine.currentTime;
    const startTs = lastStepTs ? lastStepTs + this.tickDuration : now;
    let currentTs = startTs;
    let inputIndex = 0;
    let numTicks = 0;
    let processedInputNumber = this.engine.processedInputNumber;
    const completedInputs = [];

    this.beginStep(currentTs);

    while (numTicks < this.maxTicksPerStep) {
      numTicks += 1;

      // Collect all of the inputs for this tick.
      const tickInputs = [];
      while (inputIndex < inputs.length) {
        const input = inputs[inputIndex];
        if (input.received > currentTs) {
          break;
        }
        inputIndex += 1;
        processedInputNumber = input.number;
        tickInputs.push(input);
      }

      // Feed the inputs to the game.
      for (const input of tickInputs) {
        let returnValue;
        try {
          const handlerArgs =
            input.name === 'moveTo' ? movementArgsForEngine(input.args) : input.args;
          const value = this.handleInput(currentTs, input.name, handlerArgs as object);
          returnValue = { kind: 'ok' as const, value };
        } catch (e: any) {
          const message = e instanceof Error ? e.message : String(e);
          const code =
            e && typeof e === 'object' && typeof e.code === 'string' ? e.code : undefined;
          console.error(`Input ${input._id} failed: ${message}`);
          returnValue = {
            kind: 'error' as const,
            message,
            ...(code ? { code } : {}),
          };
        }
        completedInputs.push({ inputId: input._id, returnValue });
      }

      // Simulate the game forward one tick.
      this.tick(currentTs);

      const candidateTs = currentTs + this.tickDuration;
      if (now < candidateTs) {
        break;
      }
      currentTs = candidateTs;
    }

    // Commit the step by moving time forward, consuming our inputs, and saving the game's state.
    const expectedGenerationNumber = this.engine.generationNumber;
    this.engine.currentTime = currentTs;
    this.engine.lastStepTs = lastStepTs;
    this.engine.generationNumber += 1;
    this.engine.processedInputNumber = processedInputNumber;
    const { _id, _creationTime, ...engine } = this.engine;
    const engineUpdate = { engine, completedInputs, expectedGenerationNumber };
    await this.saveStep(ctx, engineUpdate);

    console.debug(`Simulated from ${startTs} to ${currentTs} (${currentTs - startTs}ms)`);
  }
}

const completedInput = v.object({
  inputId: v.id('inputs'),
  returnValue: v.union(
    v.object({
      kind: v.literal('ok'),
      value: v.any(),
    }),
    v.object({
      kind: v.literal('error'),
      message: v.string(),
      code: v.optional(v.string()),
    }),
  ),
});

export const engineUpdate = v.object({
  engine,
  expectedGenerationNumber: v.number(),
  completedInputs: v.array(completedInput),
});
export type EngineUpdate = Infer<typeof engineUpdate>;

export async function loadEngine(
  db: DatabaseReader,
  engineId: Id<'engines'>,
  generationNumber: number,
) {
  const engine = await db.get(engineId);
  if (!engine) {
    throw new Error(`No engine found with id ${engineId}`);
  }
  if (!engine.running) {
    throw new ConvexError({
      kind: 'engineNotRunning',
      message: `Engine ${engineId} is not running`,
    });
  }
  if (engine.generationNumber !== generationNumber) {
    throw new ConvexError({ kind: 'generationNumber', message: 'Generation number mismatch' });
  }
  return engine;
}

export function mergeEngineUpdateForReplace<T extends { nextInputNumber?: number }>(
  currentEngine: { nextInputNumber?: number },
  updatedEngine: T,
): T {
  return {
    ...updatedEngine,
    nextInputNumber: currentEngine.nextInputNumber,
  };
}

export async function engineInsertInput(
  ctx: MutationCtx,
  engineId: Id<'engines'>,
  name: string,
  args: any,
  ownerTokenIdentifier?: string,
): Promise<Id<'inputs'>> {
  const now = Date.now();
  const inputId = await ctx.db.insert('inputs', {
    engineId,
    number: now,
    name,
    args,
    received: now,
    ...(ownerTokenIdentifier ? { ownerTokenIdentifier } : {}),
  });
  const input = await ctx.db.get(inputId);
  await ctx.db.patch(inputId, { number: input?._creationTime ?? now });
  return inputId;
}

export async function engineInsertOrReplacePendingMovement(
  ctx: MutationCtx,
  engineId: Id<'engines'>,
  args: any,
  ownerTokenIdentifier: string,
  universityId: string,
): Promise<
  | { inputId: Id<'inputs'>; status: 'inserted' | 'replaced' | 'rateLimited' }
  | { status: 'quotaLimited' }
> {
  const pending = await ctx.db
    .query('inputs')
    .withIndex('byEngineOwnerName', (q) =>
      q
        .eq('engineId', engineId)
        .eq('ownerTokenIdentifier', ownerTokenIdentifier)
        .eq('name', 'moveTo'),
    )
    .order('desc')
    .filter((q) => q.eq(q.field('returnValue'), undefined))
    .first();
  if (pending && movementRestartPending(pending.args)) {
    // The first replacement already invalidated the runner that could have
    // loaded the previous destination. Keep that marker on the input until it
    // completes so a request flood cannot create another generation and
    // scheduled runner for every retarget.
    return { inputId: pending._id, status: 'rateLimited' };
  }
  if (!(await consumeMovementWriteQuota(ctx, universityId, ownerTokenIdentifier))) {
    return { status: 'quotaLimited' };
  }
  if (!pending) {
    return {
      inputId: await engineInsertInput(
        ctx,
        engineId,
        'moveTo',
        movementArgsForEngine(args),
        ownerTokenIdentifier,
      ),
      status: 'inserted',
    };
  }
  await ctx.db.patch(pending._id, {
    args: movementArgsWithRestartPending(args),
  });
  return { inputId: pending._id, status: 'replaced' };
}

export async function engineInsertOrReturnPendingLifecycleInput(
  ctx: MutationCtx,
  engineId: Id<'engines'>,
  name: PublicLifecycleInputName,
  args: unknown,
  ownerTokenIdentifier: string,
  universityId: string,
): Promise<
  | { inputId: Id<'inputs'>; status: 'inserted' | 'pending' }
  | { status: 'quotaLimited' }
> {
  const pending = await ctx.db
    .query('inputs')
    .withIndex('byEngineOwnerName', (q) =>
      q
        .eq('engineId', engineId)
        .eq('ownerTokenIdentifier', ownerTokenIdentifier)
        .eq('name', name),
    )
    .order('desc')
    .filter((q) => q.eq(q.field('returnValue'), undefined))
    .first();
  if (pending) {
    return { inputId: pending._id, status: 'pending' };
  }
  if (!(await consumeLifecycleWriteQuota(ctx, universityId, ownerTokenIdentifier))) {
    return { status: 'quotaLimited' };
  }
  return {
    inputId: await engineInsertInput(ctx, engineId, name, args, ownerTokenIdentifier),
    status: 'inserted',
  };
}

export async function consumeMovementWriteQuota(
  ctx: MutationCtx,
  universityId: string,
  ownerTokenIdentifier: string,
  now = Date.now(),
): Promise<boolean> {
  const windowStartedAt = Math.floor(now / MOVEMENT_WRITE_WINDOW_MS) * MOVEMENT_WRITE_WINDOW_MS;
  const movementQuotaDayStamp = Number(getCampusDateKey(now).replaceAll('-', ''));
  const quota = await ctx.db
    .query('campusUserDailyQuotas')
    .withIndex('byUserDay', (q) =>
      q
        .eq('universityId', universityId)
        .eq('tokenIdentifier', ownerTokenIdentifier)
        .eq('dateKey', MOVEMENT_QUOTA_ROW_KEY),
    )
    .unique();
  const windowCount = quota?.issueDraftAttempts === windowStartedAt ? quota.chatMessageAttempts : 0;
  const dailyCount =
    quota?.lastChatMessageAt === movementQuotaDayStamp ? quota.issuePublishAttempts : 0;
  if (windowCount >= MOVEMENT_WRITE_WINDOW_LIMIT || dailyCount >= MOVEMENT_WRITE_DAILY_LIMIT) {
    return false;
  }

  const movementFields = {
    issuePublishAttempts: dailyCount + 1,
    issueDraftAttempts: windowStartedAt,
    chatMessageAttempts: windowCount + 1,
    lastChatMessageAt: movementQuotaDayStamp,
    updatedAt: now,
  };
  if (quota) {
    await ctx.db.patch(quota._id, movementFields);
  } else {
    await ctx.db.insert('campusUserDailyQuotas', {
      universityId,
      tokenIdentifier: ownerTokenIdentifier,
      dateKey: MOVEMENT_QUOTA_ROW_KEY,
      ...movementFields,
      createdAt: now,
    });
  }
  return true;
}

export async function consumeLifecycleWriteQuota(
  ctx: MutationCtx,
  universityId: string,
  ownerTokenIdentifier: string,
  now = Date.now(),
): Promise<boolean> {
  const windowStartedAt = Math.floor(now / LIFECYCLE_WRITE_WINDOW_MS) * LIFECYCLE_WRITE_WINDOW_MS;
  const quotaDayStamp = Number(getCampusDateKey(now).replaceAll('-', ''));
  const quota = await ctx.db
    .query('campusUserDailyQuotas')
    .withIndex('byUserDay', (q) =>
      q
        .eq('universityId', universityId)
        .eq('tokenIdentifier', ownerTokenIdentifier)
        .eq('dateKey', LIFECYCLE_QUOTA_ROW_KEY),
    )
    .unique();
  const windowCount = quota?.issueDraftAttempts === windowStartedAt ? quota.chatMessageAttempts : 0;
  const dailyCount = quota?.lastChatMessageAt === quotaDayStamp ? quota.issuePublishAttempts : 0;
  if (windowCount >= LIFECYCLE_WRITE_WINDOW_LIMIT || dailyCount >= LIFECYCLE_WRITE_DAILY_LIMIT) {
    return false;
  }

  const quotaFields = {
    issuePublishAttempts: dailyCount + 1,
    issueDraftAttempts: windowStartedAt,
    chatMessageAttempts: windowCount + 1,
    lastChatMessageAt: quotaDayStamp,
    updatedAt: now,
  };
  if (quota) {
    await ctx.db.patch(quota._id, quotaFields);
  } else {
    await ctx.db.insert('campusUserDailyQuotas', {
      universityId,
      tokenIdentifier: ownerTokenIdentifier,
      dateKey: LIFECYCLE_QUOTA_ROW_KEY,
      ...quotaFields,
      createdAt: now,
    });
  }
  return true;
}

export async function applyEngineUpdate(
  ctx: MutationCtx,
  engineId: Id<'engines'>,
  update: EngineUpdate,
) {
  const engine = await loadEngine(ctx.db, engineId, update.expectedGenerationNumber);
  if (
    engine.currentTime &&
    update.engine.currentTime &&
    update.engine.currentTime < engine.currentTime
  ) {
    throw new Error('Time moving backwards');
  }
  await ctx.db.replace(engine._id, mergeEngineUpdateForReplace(engine, update.engine));

  for (const completedInput of update.completedInputs) {
    const input = await ctx.db.get(completedInput.inputId);
    if (!input) {
      throw new Error(`Input ${completedInput.inputId} not found`);
    }
    if (input.returnValue) {
      throw new Error(`Input ${completedInput.inputId} already completed`);
    }
    input.returnValue = completedInput.returnValue;
    await ctx.db.replace(input._id, input);
  }
}
