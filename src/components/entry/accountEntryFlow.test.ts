import { jest } from '@jest/globals';
import type { CampusEntryState } from '../../../convex/campus/entryState';
import { buildCampusEntryState } from '../../../convex/campus/entryState';
import { classifyVerifiedEmail } from '../../../convex/campus/entry';
import { reviewedRegistryFixture } from '../../../shared/schoolRegistry.fixture';
import {
  AccountEntryRequests,
  resolveAccountEntry,
  shouldResumeAccountSetup,
  deleteEntryAccount,
} from './accountEntryFlow';

const identity = {
  tokenIdentifier: 'demo:test:new@stu.pku.edu.cn',
  verifiedEmail: 'new@stu.pku.edu.cn',
};

test('waiting-account deletion prepares cleanup before identity deletion and signs out last', async () => {
  const order: string[] = [];
  const cancel = jest.fn<(id: string) => Promise<unknown>>();
  await deleteEntryAccount({
    prepare: async () => { order.push('prepare'); return 'job'; },
    deleteAccount: async () => { order.push('delete'); },
    signOut: async () => { order.push('signOut'); },
    cancel,
  });
  expect(order).toEqual(['prepare', 'delete', 'signOut']);
  expect(cancel).not.toHaveBeenCalled();
});

test('failed identity deletion cancels only its prepared job, preserving the original error', async () => {
  const failure = new Error('Identity deletion unavailable');
  const cancel = jest.fn<(id: string) => Promise<unknown>>().mockRejectedValue(new Error('Cancel unavailable'));
  const signOut = jest.fn<() => Promise<void>>();
  await expect(deleteEntryAccount({
    prepare: async () => 'job',
    deleteAccount: async () => { throw failure; },
    cancel, signOut,
  })).rejects.toBe(failure);
  expect(cancel).toHaveBeenCalledWith('job');
  expect(signOut).not.toHaveBeenCalled();
});

test('failed preparation never deletes identity; sign-out failure never cancels confirmed deletion', async () => {
  const deleteAccount = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const cancel = jest.fn<(id: string) => Promise<unknown>>();
  await expect(deleteEntryAccount({
    prepare: async () => { throw new Error('Prepare unavailable'); },
    deleteAccount, cancel,
  })).rejects.toThrow('Prepare unavailable');
  expect(deleteAccount).not.toHaveBeenCalled();
  await expect(deleteEntryAccount({
    prepare: async () => 'job', deleteAccount, cancel,
    signOut: async () => { throw new Error('Sign-out unavailable'); },
  })).rejects.toThrow('Sign-out unavailable');
  expect(deleteAccount).toHaveBeenCalledTimes(1);
  expect(cancel).not.toHaveBeenCalled();
});
const profileState = buildCampusEntryState({
  ...identity,
  profile: null,
  classification: classifyVerifiedEmail(identity.verifiedEmail, reviewedRegistryFixture),
});
const waitingState: CampusEntryState = {
  ...profileState,
  betaStatus: 'waiting',
  recommendedNextScreen: 'waitlist',
  accessMode: 'waitlist',
  availableDestinations: [],
};
const missingState: CampusEntryState = { ...waitingState, betaStatus: 'registration_required' };

test('live waiting and incomplete states discard a previous game handoff', () => {
  for (const state of [
    waitingState,
    missingState,
    profileState,
    { ...profileState, isAuthenticated: false },
  ]) {
    expect(shouldResumeAccountSetup(state)).toBe(true);
  }
  expect(shouldResumeAccountSetup(undefined)).toBe(false);
  expect(
    shouldResumeAccountSetup({
      ...profileState,
      recommendedNextScreen: 'visitor',
      accessMode: 'visitor',
    }),
  ).toBe(false);
  // A "game" recommendation without an admitted profile is insufficient.
  expect(shouldResumeAccountSetup({ ...profileState, recommendedNextScreen: 'game' })).toBe(true);
});

test('local registration sends an explicit create intent and resolves the backend step', async () => {
  const register = jest.fn(() => Promise.resolve(undefined));
  const resolve = jest.fn(() => Promise.resolve(waitingState));
  const onRegistered = jest.fn();
  expect(
    await resolveAccountEntry({
      identity,
      intent: 'register',
      clerkConfigured: false,
      homeUniversityId: 'pku_town',
      register,
      resolve,
      onRegistered,
    }),
  ).toBe(waitingState);
  expect(register).toHaveBeenCalledWith({
    ...identity,
    intent: 'create',
    homeUniversityId: 'pku_town',
  });
  expect(onRegistered).toHaveBeenCalledTimes(1);
});

test('a rejected duplicate cannot fall through to existing gameplay state', async () => {
  const duplicate = { data: { code: 'ACCOUNT_ALREADY_REGISTERED' } };
  const register = jest.fn(() => Promise.reject(duplicate));
  const resolve = jest.fn(() => Promise.resolve(profileState));
  await expect(
    resolveAccountEntry({
      identity,
      intent: 'register',
      clerkConfigured: false,
      register,
      resolve,
    }),
  ).rejects.toBe(duplicate);
  expect(resolve).not.toHaveBeenCalled();
});

test.each(['login', 'resume'] as const)(
  '%s does not create a missing local account',
  async (intent) => {
    const register = jest.fn(() => Promise.resolve(undefined));
    await expect(
      resolveAccountEntry({
        identity,
        intent,
        clerkConfigured: false,
        register,
        resolve: () => missingState,
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_NOT_REGISTERED' });
    expect(register).not.toHaveBeenCalled();
  },
);

test.each([waitingState, profileState])(
  'login resumes an existing step without a code or registration mutation',
  async (state) => {
    const register = jest.fn(() => Promise.resolve(undefined));
    expect(
      await resolveAccountEntry({
        identity,
        intent: 'login',
        clerkConfigured: false,
        homeUniversityId: 'ruc',
        register,
        resolve: () => state,
      }),
    ).toBe(state);
    expect(register).not.toHaveBeenCalled();
  },
);

test('verified Clerk signup retries resume the backend registration idempotently', async () => {
  const register = jest.fn(() => Promise.resolve(undefined));
  await resolveAccountEntry({
    identity,
    intent: 'register',
    clerkConfigured: true,
    register,
    resolve: () => waitingState,
  });
  expect(register).toHaveBeenCalledWith({
    ...identity,
    intent: 'resume',
    homeUniversityId: undefined,
  });
});

test('refresh after Clerk verification recovers a waiting registration without a remembered code', async () => {
  const register = jest.fn(() => Promise.resolve(undefined));
  const resolve = jest
    .fn<() => Promise<CampusEntryState>>()
    .mockResolvedValueOnce(missingState)
    .mockResolvedValueOnce(waitingState);
  expect(
    await resolveAccountEntry({
      identity,
      intent: 'resume',
      clerkConfigured: true,
      register,
      resolve,
    }),
  ).toBe(waitingState);
  expect(register).toHaveBeenCalledWith({ ...identity, intent: 'resume' });
  expect(resolve).toHaveBeenCalledTimes(2);
});

test('accepts the canonical Convex account ID for a verified Clerk session', async () => {
  const state = { ...waitingState, tokenIdentifier: 'https://issuer.test|user_123' };
  expect(
    await resolveAccountEntry({
      identity: { ...identity, tokenIdentifier: 'user_123' },
      intent: 'login',
      clerkConfigured: true,
      resolve: () => state,
    }),
  ).toBe(state);
});

test.each([
  { ...waitingState, isAuthenticated: false },
  { ...waitingState, verifiedEmail: 'other@stu.pku.edu.cn' },
  { ...waitingState, tokenIdentifier: 'another-local-account' },
])('cannot route from a mismatched or unauthenticated local result', async (state) => {
  await expect(
    resolveAccountEntry({
      identity,
      intent: 'login',
      clerkConfigured: false,
      resolve: () => state,
    }),
  ).rejects.toThrow(/verified session/);
});

test('registration acknowledgement survives a subsequent lookup failure for a safe resume retry', async () => {
  const register = jest.fn(() => Promise.resolve(undefined));
  const onRegistered = jest.fn();
  await expect(
    resolveAccountEntry({
      identity,
      intent: 'register',
      clerkConfigured: false,
      register,
      onRegistered,
      resolve: () => {
        throw new Error('Temporary lookup failure');
      },
    }),
  ).rejects.toThrow('Temporary lookup failure');
  expect(onRegistered).toHaveBeenCalledTimes(1);
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test('concurrent session callbacks resolve and route the account exactly once', async () => {
  const requests = new AccountEntryRequests();
  const pending = deferred<CampusEntryState>();
  const operation = jest.fn(() => pending.promise);
  const commit = jest.fn<(result: CampusEntryState) => void>();
  const fail = jest.fn();
  const first = requests.run('account', operation, commit, fail);
  const second = requests.run('account', operation, commit, fail);
  expect(first).toBe(second);
  pending.resolve(waitingState);
  await Promise.all([first, second]);
  expect(operation).toHaveBeenCalledTimes(1);
  expect(commit).toHaveBeenCalledTimes(1);
  expect(fail).not.toHaveBeenCalled();
});

test.each(['resolve', 'reject'] as const)(
  'back/switch/sign-out ignores a delayed %s',
  async (outcome) => {
    const requests = new AccountEntryRequests();
    const pending = deferred<string>();
    const commit = jest.fn<(result: string) => void>();
    const fail = jest.fn();
    const running = requests.run('account', () => pending.promise, commit, fail);
    await Promise.resolve();
    requests.invalidate();
    if (outcome === 'resolve') pending.resolve('old account');
    else pending.reject(new Error('Old error'));
    await running;
    expect(commit).not.toHaveBeenCalled();
    expect(fail).not.toHaveBeenCalled();
  },
);

test('a new account supersedes an older in-flight response', async () => {
  const requests = new AccountEntryRequests();
  const pending = deferred<string>();
  const oldCommit = jest.fn<(result: string) => void>();
  const newCommit = jest.fn<(result: string) => void>();
  const fail = jest.fn();
  const old = requests.run('old', () => pending.promise, oldCommit, fail);
  await Promise.resolve();
  await requests.run('new', () => Promise.resolve('new account'), newCommit, fail);
  pending.resolve('old account');
  await old;
  expect(oldCommit).not.toHaveBeenCalled();
  expect(newCommit).toHaveBeenCalledWith('new account');
});

test('Strict Mode restoration cancels the first effect and accepts the replayed effect once', async () => {
  const requests = new AccountEntryRequests();
  const abandonedOperation = jest.fn(() => Promise.resolve('abandoned'));
  const commit = jest.fn<(result: string) => void>();
  const fail = jest.fn();
  const first = requests.run('same-account', abandonedOperation, commit, fail);
  requests.invalidate();
  const replay = requests.run('same-account', () => Promise.resolve('restored'), commit, fail);
  await Promise.all([first, replay]);
  expect(abandonedOperation).not.toHaveBeenCalled();
  expect(commit).toHaveBeenCalledTimes(1);
  expect(commit).toHaveBeenCalledWith('restored');
});
