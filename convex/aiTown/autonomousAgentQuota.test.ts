import { jest } from '@jest/globals';
import {
  AUTONOMOUS_AGENT_DAILY_BUDGET_UNITS,
  AUTONOMOUS_AGENT_OPERATION_COST,
  AUTONOMOUS_AGENT_QUOTA_ROW_KEY,
  AUTONOMOUS_AGENT_QUOTA_TOKEN,
  autonomousAgentQuotaDateStamp,
  consumeAutonomousAgentQuota,
  hasAutonomousAgentBudget,
} from './autonomousAgentQuota';

function createQuotaContext({
  universityId = 'thu_town',
  quota = null,
}: {
  universityId?: string | null;
  quota?: any;
} = {}) {
  const quotaEq = jest.fn();
  const query = jest.fn((table: string) => ({
    withIndex: (_index: string, builder: (q: any) => unknown) => {
      const q: any = {};
      q.eq = jest.fn((field: string, value: unknown) => {
        if (table === 'campusUserDailyQuotas') quotaEq(field, value);
        return q;
      });
      builder(q);
      return {
        unique: jest.fn(async () =>
          table === 'worldStatus' ? (universityId ? { universityId } : null) : quota,
        ),
      };
    },
  }));
  const insert = jest.fn(async () => 'quota-id');
  const patch = jest.fn(async () => undefined);
  return { ctx: { db: { query, insert, patch } } as any, insert, patch, quotaEq };
}

describe('autonomous agent quota', () => {
  test('checks invitation eligibility without consuming budget and recovers on the next campus day', async () => {
    const now = Date.UTC(2026, 8, 8, 8);
    const { ctx, insert, patch } = createQuotaContext({
      quota: {
        _id: 'quota-id',
        issuePublishAttempts: AUTONOMOUS_AGENT_DAILY_BUDGET_UNITS,
        lastChatMessageAt: autonomousAgentQuotaDateStamp(now),
      },
    });
    await expect(hasAutonomousAgentBudget(ctx, 'world-id' as any, now)).resolves.toBe(false);
    await expect(hasAutonomousAgentBudget(ctx, 'world-id' as any, now + 86400_000)).resolves.toBe(
      true,
    );
    expect(insert).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });

  test('uses conservative provider-equivalent operation costs', () => {
    expect(AUTONOMOUS_AGENT_DAILY_BUDGET_UNITS).toBe(200);
    expect(AUTONOMOUS_AGENT_OPERATION_COST).toEqual({
      generateMessage: 2,
      rememberConversation: 12,
    });
  });

  test('creates one fixed schema-compatible row per campus', async () => {
    const now = Date.UTC(2026, 7, 28, 9, 30, 5);
    const { ctx, insert, quotaEq } = createQuotaContext();

    await expect(
      consumeAutonomousAgentQuota(ctx, 'world-id' as any, 'rememberConversation', now),
    ).resolves.toBe(true);
    expect(quotaEq).toHaveBeenCalledWith('universityId', 'thu_town');
    expect(quotaEq).toHaveBeenCalledWith('tokenIdentifier', AUTONOMOUS_AGENT_QUOTA_TOKEN);
    expect(quotaEq).toHaveBeenCalledWith('dateKey', AUTONOMOUS_AGENT_QUOTA_ROW_KEY);
    expect(insert).toHaveBeenCalledWith('campusUserDailyQuotas', {
      universityId: 'thu_town',
      tokenIdentifier: AUTONOMOUS_AGENT_QUOTA_TOKEN,
      dateKey: AUTONOMOUS_AGENT_QUOTA_ROW_KEY,
      issuePublishAttempts: AUTONOMOUS_AGENT_OPERATION_COST.rememberConversation,
      issueDraftAttempts: 0,
      chatMessageAttempts: 0,
      lastChatMessageAt: 20260828,
      createdAt: now,
      updatedAt: now,
    });
  });

  test('rejects before writing when the campus daily budget is exhausted', async () => {
    const now = Date.UTC(2026, 7, 28, 9, 30, 5);
    const { ctx, insert, patch } = createQuotaContext({
      quota: {
        _id: 'quota-id',
        issuePublishAttempts: AUTONOMOUS_AGENT_DAILY_BUDGET_UNITS - 1,
        lastChatMessageAt: autonomousAgentQuotaDateStamp(now),
      },
    });

    await expect(
      consumeAutonomousAgentQuota(ctx, 'world-id' as any, 'generateMessage', now),
    ).resolves.toBe(false);
    expect(insert).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });

  test('resets the fixed row at the UTC+8 date boundary', async () => {
    const now = Date.UTC(2026, 7, 28, 16, 0, 0);
    const { ctx, patch } = createQuotaContext({
      quota: {
        _id: 'quota-id',
        issuePublishAttempts: AUTONOMOUS_AGENT_DAILY_BUDGET_UNITS,
        lastChatMessageAt: 20260828,
      },
    });

    await expect(
      consumeAutonomousAgentQuota(ctx, 'world-id' as any, 'generateMessage', now),
    ).resolves.toBe(true);
    expect(patch).toHaveBeenCalledWith('quota-id', {
      issuePublishAttempts: AUTONOMOUS_AGENT_OPERATION_COST.generateMessage,
      issueDraftAttempts: 0,
      chatMessageAttempts: 0,
      lastChatMessageAt: 20260829,
      updatedAt: now,
    });
  });

  test('fails closed without a campus-bound world and does not create a global row', async () => {
    const { ctx, insert, patch } = createQuotaContext({ universityId: null });

    await expect(
      consumeAutonomousAgentQuota(ctx, 'world-id' as any, 'generateMessage'),
    ).resolves.toBe(false);
    expect(insert).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });
});
