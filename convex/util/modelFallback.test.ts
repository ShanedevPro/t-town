import { routeModelFallback } from './modelFallback';

const candidates = ['qwen3.8-max', 'deepseek-v3.2', 'glm-5.3', 'qwen3.8-flash'];

describe('shared model deadlines', () => {
  test('keeps existing default limits and a final Flash reserve inside 75 seconds', async () => {
    let clock = 1000;
    const calls: { model: string; start: number; deadline: number }[] = [];
    const output = await routeModelFallback({
      candidates,
      budgetMs: 75_000,
      now: () => clock,
      generate: async (model, deadline) => {
        calls.push({ model, start: clock, deadline });
        clock = deadline;
        if (model !== 'qwen3.8-flash') throw new Error('timeout');
        return { outcome: 'ok' };
      },
    });
    expect(output).toBe('ok');
    expect(calls.map((c) => c.deadline - c.start)).toEqual([20_000, 20_000, 10_000, 25_000]);
    expect(clock).toBe(76_000);
  });
  test('allows a larger first translation payload while preserving the total and Flash reserve', async () => {
    let clock = 1000;
    const calls: { model: string; start: number; deadline: number }[] = [];
    await routeModelFallback({
      candidates,
      budgetMs: 75_000,
      now: () => clock,
      candidateBudgetMs: (model) => (model === candidates[0] ? 35_000 : undefined),
      generate: async (model, deadline) => {
        calls.push({ model, start: clock, deadline });
        clock = deadline;
        if (model !== 'qwen3.8-flash') throw new Error('timeout');
        return { outcome: 'ok' };
      },
    });
    expect(calls.map((c) => c.model)).toEqual([candidates[0], candidates[1], candidates[3]]);
    expect(calls.map((c) => c.deadline - c.start)).toEqual([35_000, 15_000, 25_000]);
    expect(clock).toBe(76_000);
  });
  test('a larger model allowance cannot extend a shorter remaining execution budget', async () => {
    let deadlineSeen = 0;
    await routeModelFallback({
      candidates: [candidates[0]],
      budgetMs: 12_000,
      now: () => 1000,
      candidateBudgetMs: () => 35_000,
      generate: async (_model, deadline) => {
        deadlineSeen = deadline;
        return { outcome: 'ok' };
      },
    });
    expect(deadlineSeen).toBe(13_000);
  });
  test('lease/budget rejection stops before another physical request', async () => {
    let requests = 0;
    const stopped = new Error('stale lease');
    await expect(
      routeModelFallback({
        candidates,
        shouldStop: (e) => e === stopped,
        generate: async () => {
          requests++;
          throw stopped;
        },
      }),
    ).rejects.toBe(stopped);
    expect(requests).toBe(1);
  });
});
