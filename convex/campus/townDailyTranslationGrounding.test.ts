import {
  assertTownElapsedPromiseTranslation,
  assertTownDailyTranslationGrounding,
} from './townDailyTranslationGrounding';
import { classifyTownDailyFailure } from './townDailyFailures';

test.each([
  [
    '马斯克承诺两日未兑现，桌腿仍为普通钢管',
    "Elon Musk's two-day promise unfulfilled, table legs remain ordinary steel pipes",
  ],
  ['他的承诺三天仍未兑现。', 'His three-day commitment remains unfulfilled.'],
  ['约定已有12日未履行。', 'The twelve-day pledge remains unfulfilled.'],
  ['承诺十日未实现。', 'The 10–day promise remains unfulfilled.'],
])('rejects converting elapsed unfulfilled time into a deadline: %s', (zh, en) => {
  expect(() => assertTownElapsedPromiseTranslation(zh, en)).toThrow(
    'TOWN_DAILY_TRANSLATION_DURATION_ROLE',
  );
  expect(classifyTownDailyFailure(new Error('TOWN_DAILY_TRANSLATION_DURATION_ROLE'))).toBe(
    'invalid_output',
  );
});

test.each([
  [
    '马斯克承诺两日未兑现，桌腿仍为普通钢管',
    "Elon Musk's promise has remained unfulfilled for two days; the table legs are still ordinary steel pipes.",
  ],
  ['他的承诺三天仍未兑现。', 'His promise has been unfulfilled for three days.'],
  ['马斯克承诺两日内兑现，至今未完成。', "Elon Musk's two-day promise remains unfulfilled."],
  ['承诺两日未兑现。', 'The promise has gone unfulfilled for two days, not a two-day promise.'],
  [
    '承诺两日内兑现。两日后，另一个承诺两日未兑现。',
    'The two-day promise was separate from another promise, which has remained unfulfilled for two days.',
  ],
  ['居民花了两日画草图。', 'Residents spent two days sketching.'],
])('allows elapsed translations and actual recorded deadlines: %s', (zh, en) => {
  expect(() => assertTownElapsedPromiseTranslation(zh, en)).not.toThrow();
});

test('quiet26 saying someone was right cannot become taking a joke to heart', () => {
  expect(() =>
    assertTownDailyTranslationGrounding(
      '方才那句是玩笑，倒真叫你说中了。',
      'What I said just now was a joke, yet you took it to heart.',
    ),
  ).toThrow('TOWN_DAILY_TRANSLATION_REACTION');
  expect(classifyTownDailyFailure(new Error('TOWN_DAILY_TRANSLATION_REACTION'))).toBe(
    'invalid_output',
  );
});

test.each([
  ['方才那句是玩笑，倒真叫你说中了。', 'What I said just now was a joke; you really were right.'],
  ['倒真叫你说中了。', 'You hit the nail on the head.'],
  ['你把玩笑放在心上了，倒真叫她说中了。', 'You took the joke to heart; she was right.'],
  ['倒真叫你说中了，但不是你当真了。', 'You were right, but you did not take it to heart.'],
])('allows faithful reaction wording and genuinely mixed reactions: %s', (zh, en) => {
  expect(() => assertTownDailyTranslationGrounding(zh, en)).not.toThrow();
});
