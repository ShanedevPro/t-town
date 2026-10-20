import { sortIssuesForCouncil } from './councilRuntime';

describe('council issue selection', () => {
  test('sorts by heat then recency and caps at three visible issues', () => {
    const sorted = sortIssuesForCouncil([
      { supportCount: 1, opposeCount: 0, createdAt: 100, visibility: 'visible' as const },
      { supportCount: 2, opposeCount: 2, createdAt: 90, visibility: 'visible' as const },
      { supportCount: 2, opposeCount: 2, createdAt: 120, visibility: 'visible' as const },
      { supportCount: 10, opposeCount: 0, createdAt: 80, visibility: 'hidden' as const },
      { supportCount: 3, opposeCount: 0, createdAt: 130, visibility: 'visible' as const },
    ]);

    expect(sorted.map((issue) => issue.createdAt)).toEqual([120, 90, 130]);
  });

  test('uses total heat instead of support-only priority', () => {
    const sorted = sortIssuesForCouncil([
      { supportCount: 5, opposeCount: 0, createdAt: 100, visibility: 'visible' as const },
      { supportCount: 2, opposeCount: 5, createdAt: 90, visibility: 'visible' as const },
    ]);

    expect(sorted.map((issue) => issue.createdAt)).toEqual([90, 100]);
  });
});
