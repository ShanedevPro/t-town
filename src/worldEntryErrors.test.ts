import { classifyWorldEntryError } from './worldEntryErrors';
import { WorldInputProcessingError } from './hooks/sendInput';

describe('world entry errors', () => {
  test('recognizes the ninth-player capacity rejection', () => {
    expect(
      classifyWorldEntryError(
        new WorldInputProcessingError('Campus is at capacity.', 'WORLD_FULL'),
      ).kind,
    ).toBe('capacity');
  });

  test('uses a safe fallback for an unexpected backend error', () => {
    expect(
      classifyWorldEntryError(
        new Error('[CONVEX Q(world:state)] Request ID: private'),
        {
          fallback: '进入校园失败，请重试。',
          language: 'zh',
        },
      ),
    ).toEqual({
      kind: 'generic',
      message: '进入校园失败，请重试。',
    });
  });
});
