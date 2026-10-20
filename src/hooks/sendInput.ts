import { ConvexReactClient, useConvex } from 'convex/react';
import { InputArgs, InputReturnValue, Inputs } from '../../convex/aiTown/inputs';
import { api } from '../../convex/_generated/api';
import { Id } from '../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from '../../convex/campus/identity';

export class QueryWaitTimeoutError extends Error {
  readonly code = 'QUERY_WAIT_TIMEOUT';

  constructor() {
    super('Timed out waiting for the latest town state.');
    this.name = 'QueryWaitTimeoutError';
  }
}

export class WorldInputProcessingError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'WorldInputProcessingError';
  }
}

type InputStatus<T> =
  | {
      kind: 'ok';
      value: T;
    }
  | {
      kind: 'error';
      message: string;
      code?: string;
    }
  | null
  | undefined;

export type InputWaitOutcome<T> =
  | {
      status: 'completed';
      value: T;
    }
  | {
      status: 'pending';
      inputId: Id<'inputs'>;
    };

export type SubmittedInputOutcome<T> = {
  inputId: Id<'inputs'>;
  outcome: InputWaitOutcome<T>;
};

export async function waitForQueryResult<T>(
  watch: ReturnType<ConvexReactClient['watchQuery']>,
  isReady: (result: T | undefined) => boolean,
  timeoutMs?: number,
) {
  let result = watch.localQueryResult() as T | undefined;
  if (isReady(result)) {
    return result;
  }

  let dispose: undefined | (() => void);
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      if (timeoutMs !== undefined) {
        timeout = setTimeout(() => reject(new QueryWaitTimeoutError()), timeoutMs);
      }
      dispose = watch.onUpdate(() => {
        try {
          result = watch.localQueryResult() as T | undefined;
        } catch (e: any) {
          reject(e);
          return;
        }
        if (isReady(result)) {
          resolve(result);
        }
      });
    });
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
    dispose?.();
  }
}

function completedInputOutcome<T>(
  inputId: Id<'inputs'>,
  result: InputStatus<T>,
): InputWaitOutcome<T> {
  if (result === undefined || result === null) {
    return { status: 'pending', inputId };
  }
  if (result.kind === 'error') {
    throw new WorldInputProcessingError(result.message, result.code);
  }
  return { status: 'completed', value: result.value };
}

export async function queryInputOutcome<T>(
  convex: ConvexReactClient,
  inputId: Id<'inputs'>,
  identityArgs: CampusIdentityArgs = {},
): Promise<InputWaitOutcome<T>> {
  const result = (await convex.query(api.aiTown.main.inputStatus, {
    inputId,
    ...identityArgs,
  })) as InputStatus<T>;
  return completedInputOutcome(inputId, result);
}

export async function waitForInputOutcome<T>(
  convex: ConvexReactClient,
  inputId: Id<'inputs'>,
  timeoutMs: number,
  identityArgs: CampusIdentityArgs = {},
): Promise<InputWaitOutcome<T>> {
  const queryArgs = { inputId, ...identityArgs };
  const watch = convex.watchQuery(api.aiTown.main.inputStatus, queryArgs);
  try {
    const result = await waitForQueryResult<InputStatus<T>>(
      watch,
      (status) => status !== undefined && status !== null,
      timeoutMs,
    );
    return completedInputOutcome(inputId, result);
  } catch (error) {
    if (!(error instanceof QueryWaitTimeoutError)) {
      throw error;
    }
  }

  return await queryInputOutcome<T>(convex, inputId, identityArgs);
}

export async function waitForInput(
  convex: ConvexReactClient,
  inputId: Id<'inputs'>,
  timeoutMs?: number,
  identityArgs: CampusIdentityArgs = {},
) {
  const watch = convex.watchQuery(api.aiTown.main.inputStatus, { inputId, ...identityArgs });
  const result = await waitForQueryResult<ReturnType<typeof watch.localQueryResult>>(
    watch,
    (status) => status !== undefined && status !== null,
    timeoutMs,
  );
  if (!result) {
    throw new Error(`Input ${inputId} was never processed.`);
  }
  if (result.kind === 'error') {
    throw new WorldInputProcessingError(result.message, result.code);
  }
  return result.value;
}

export async function sendInputForOutcome<Name extends keyof Inputs>(
  convex: ConvexReactClient,
  engineId: Id<'engines'>,
  name: Name,
  args: InputArgs<Name>,
  timeoutMs: number,
  identityArgs: CampusIdentityArgs = {},
): Promise<SubmittedInputOutcome<InputReturnValue<Name>>> {
  const inputId = await convex.mutation(api.world.sendWorldInput, {
    engineId,
    name,
    args,
    ...identityArgs,
  });
  const outcome = await waitForInputOutcome<InputReturnValue<Name>>(
    convex,
    inputId,
    timeoutMs,
    identityArgs,
  );
  return { inputId, outcome };
}

export function createMovementRequestId() {
  const randomPart =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `move:${randomPart}`;
}

export function useSendInput<Name extends keyof Inputs>(
  engineId: Id<'engines'>,
  name: Name,
): (args: InputArgs<Name>) => Promise<InputReturnValue<Name>> {
  const convex = useConvex();
  return async (args) => {
    const inputId = await convex.mutation(api.world.sendWorldInput, { engineId, name, args });
    return await waitForInput(convex, inputId);
  };
}

export function useSendInputOutcome<Name extends keyof Inputs>(
  engineId: Id<'engines'>,
  name: Name,
  timeoutMs: number,
  identityArgs: CampusIdentityArgs = {},
): (args: InputArgs<Name>) => Promise<SubmittedInputOutcome<InputReturnValue<Name>>> {
  const convex = useConvex();
  return async (args) => {
    return await sendInputForOutcome(convex, engineId, name, args, timeoutMs, identityArgs);
  };
}
