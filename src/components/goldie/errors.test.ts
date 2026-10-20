import { questErrorMessage } from './errors';
import { preparationErrorMessage } from '../pet-adventure/preparationError';
test('quest failures explain the action without displaying backend traces', () => {
  expect(
    questErrorMessage({ data: 'Walk closer to Goldie to collect your rewards.' }, true),
  ).toContain('Walk closer');
  expect(questErrorMessage(new Error('[Request ID: internal] secret provider failure'), true)).toBe(
    'Your progress has not synced yet. Please retry.',
  );
  expect(questErrorMessage(undefined, false)).toBe('进度暂未同步，请重试。');
});
test('saved-plan errors preserve the draft and distinguish saving from departure', () => {
  expect(preparationErrorMessage(new Error('offline'), 'en', 'save-plan')).toContain(
    'input is kept',
  );
  expect(
    preparationErrorMessage(
      { data: 'Your travel plan changed in another tab. Review it before saving again.' },
      'zh',
      'save-plan',
    ),
  ).toContain('恢复已保存的计划');
});
