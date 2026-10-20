import { ShowcaseEmotionTracker } from './showcaseInteraction';

describe('persistent local showcase emotion', () => {
  test('baselines old messages and only applies unseen completed replies', () => {
    const tracker = new ShowcaseEmotionTracker();
    const old = [{ _id: 'old', emotion: 'proud' }, { _id: 'missing' }];
    expect(tracker.observe('s', undefined, true)).toBe('neutral');
    expect(tracker.observe('s', old, true)).toBe('neutral');
    tracker.select('shy');
    const reply = [...old, { _id: 'new', emotion: 'happy' }];
    expect(tracker.observe('s', reply, true)).toBe('happy');
    tracker.select('annoyed');
    expect(tracker.observe('s', reply, true)).toBe('annoyed');
    expect(tracker.observe('s', [...reply, { _id: 'invalid', emotion: 'thinking' }], true)).toBe(
      'annoyed',
    );
    expect(tracker.observe('s', [...reply, { _id: 'missing-new' }], true)).toBe('annoyed');
  });
  test('empty hydrated transcript accepts its first new reply', () => {
    const tracker = new ShowcaseEmotionTracker();
    tracker.observe('s', [], true);
    expect(tracker.observe('s', [{ _id: 'first', emotion: 'attentive' }], true)).toBe('attentive');
  });
  test('history advances deduplication without changing mood and session closure resets it', () => {
    const tracker = new ShowcaseEmotionTracker();
    tracker.observe('s', [], true);
    tracker.select('proud');
    const history = [{ _id: 'h', emotion: 'happy' }];
    expect(tracker.observe('s', history, false)).toBe('proud');
    expect(tracker.observe('s', history, true)).toBe('proud');
    expect(tracker.observe('s2', history, true)).toBe('neutral');
    tracker.select('shy');
    expect(tracker.observe(undefined, undefined, true)).toBe('neutral');
  });
  test('rapid actions are immediate and persistent without timers', () => {
    const tracker = new ShowcaseEmotionTracker();
    expect(tracker.select('happy')).toBe('happy');
    expect(tracker.select('proud')).toBe('proud');
    expect(tracker.select('annoyed')).toBe('annoyed');
  });
});
