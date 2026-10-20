import { jest } from '@jest/globals';
import {
  reportAddsUnrecordedDumplingCount,
  reportAddsUnrecordedDumplingConsumption,
  reportContradictsFailedGameOutcome,
  type ReportOutcomeMoment,
} from './reportOutcome';
import { POSTCARD_SCENES } from '../../data/petAdventure/postcardScenes';
import { PET_ACTIVITY_FACTS } from '../../data/petAdventure/activities';

const request = jest.fn(() => {
  throw new Error('No model requests are permitted in these pure scope tests.');
});
jest.unstable_mockModule('../util/llm', () => ({
  chatCompletion: request,
  getChatModel: () => 'mock-model',
}));
const { reportScopeInstructions } = await import('./ai');

const failed: ReportOutcomeMoment = {
  id: 'failed-game',
  actionId: 'activity:wdk-paper-crown',
  outcome: 'failed',
};
const report = (text: string, title = '') => ({ title, text, eventIds: [failed.id] });

describe('saved failed game outcome contradictions', () => {
  test('rejects the reproduced English fox report despite its completed activity description', () => {
    expect(
      reportContradictsFailedGameOutcome(
        report(
          'I finally finished that solo computer-game challenge at the internet cafe! It was a tough fight, but I stuck with it and won. I also jotted down some new ideas from my creative workshops to keep exploring.',
          'Solo Victory at the Cafe',
        ),
        [failed],
      ),
    ).toBe(true);
  });

  test.each([
    ['I stuck with it and won.', ''],
    ['I felt happy about trying again.', 'Solo Victory at the Cafe'],
    ['I was victorious in the game.', ''],
    ['Not only did I win, I had fun.', ''],
    ['I did not win at first, but I won in the end.', ''],
    ['No wonder I won.', ''],
    ['我坚持下来，终于赢了这场游戏。', ''],
    ['我获胜了！', ''],
    ['我成功通关了游戏。', ''],
    ['尝试很有趣。', '网吧里的胜利'],
    ['我尝试后赢下了挑战。', ''],
    ['我没有获胜，不过最后通关了。', ''],
  ])('rejects an affirmative claim in text/title: %s / %s', (text, title) => {
    expect(reportContradictsFailedGameOutcome(report(text, title), [failed])).toBe(true);
  });

  test.each([
    'I finished a round and felt proud of trying.',
    'I did not win, but I enjoyed trying.',
    "I didn't win the challenge.",
    "I won't win today.",
    'I won’t win today.',
    "I wouldn't win without practice.",
    'I never won a round.',
    'There was no victory today.',
    'Victory was not mine.',
    "Victory wasn't possible today.",
    'Victory wasn’t possible today.',
    'Victory eluded me, but trying was fun.',
    'I won nothing this time.',
    'I failed to win.',
    'I hope to win next time.',
    "I wish I'd won.",
    'I hope I won, but the result is uncertain.',
    'Maybe I won.',
    "Perhaps I've won.",
    'I might have won.',
    'I could win another time.',
    'I nearly won.',
    'Did I win?',
    'I wonder whether I won.',
    'I won, perhaps?',
    'Trying felt like a victory.',
    '我完成了一局挑战，尝试的过程很快乐。',
    '我没有赢了这一局。',
    '我没能通关，但尝试很开心。',
    '我并未获胜。',
    '这不算胜利。',
    '我希望下次通关。',
    '我想要赢得挑战。',
    '也许我赢了，但我不知道结果。',
    '我不确定是否通关。',
    '我差点获胜。',
    '我通关了吗？',
    '通关失败，不过尝试很有趣。',
    '胜利并不属于我。',
    '尝试带来了胜利般的感觉。',
  ])('preserves negated, uncertain or creative prose: %s', (text) => {
    expect(reportContradictsFailedGameOutcome(report(text), [failed])).toBe(false);
  });

  test('checks title and text independently, so a negative body cannot excuse a false title', () => {
    expect(reportContradictsFailedGameOutcome(report('I did not win.', 'Victory!'), [failed])).toBe(
      true,
    );
    expect(reportContradictsFailedGameOutcome(report('I won.', 'No victory today'), [failed])).toBe(
      true,
    );
  });

  test('also recognizes the saved arcade challenge action', () => {
    expect(
      reportContradictsFailedGameOutcome(report('I won.'), [
        { ...failed, actionId: 'try_arcade_challenge' },
      ]),
    ).toBe(true);
  });

  test('allows an actual successful supporting game outcome', () => {
    expect(
      reportContradictsFailedGameOutcome(report('I won.'), [{ ...failed, outcome: 'success' }]),
    ).toBe(false);
    expect(
      reportContradictsFailedGameOutcome(
        { text: 'I won one challenge.', eventIds: [failed.id, 'successful-game'] },
        [failed, { ...failed, id: 'successful-game', outcome: 'success' }],
      ),
    ).toBe(false);
  });

  test('an uncited success cannot override the failed supporting game', () => {
    expect(
      reportContradictsFailedGameOutcome(report('I won.'), [
        failed,
        { ...failed, id: 'uncited-success', outcome: 'success' },
      ]),
    ).toBe(true);
  });

  test('ignores uncited failed games when the report describes a different saved activity', () => {
    expect(
      reportContradictsFailedGameOutcome(
        { text: 'I enjoyed the bookshop.', title: 'A small victory', eventIds: ['bookshop'] },
        [failed, { id: 'bookshop', actionId: 'browse_bookshop_shelves', outcome: 'success' }],
      ),
    ).toBe(false);
    expect(reportContradictsFailedGameOutcome({ text: 'I won.', eventIds: [] }, [failed])).toBe(
      false,
    );
  });

  test('missing legacy outcome/action remains compatible and does not imply a failure', () => {
    expect(reportContradictsFailedGameOutcome(report('I won.'), [{ id: failed.id }])).toBe(false);
    expect(
      reportContradictsFailedGameOutcome(report('I won.'), [{ ...failed, outcome: undefined }]),
    ).toBe(false);
    expect(
      reportContradictsFailedGameOutcome({ text: 'I won.', eventIds: [failed.id, 'legacy-game'] }, [
        failed,
        { id: 'legacy-game', actionId: failed.actionId },
      ]),
    ).toBe(false);
  });

  test('reports without supporting IDs can still be checked against supplied structured moments', () => {
    expect(reportContradictsFailedGameOutcome({ text: 'I won.' }, [failed])).toBe(true);
    expect(
      reportContradictsFailedGameOutcome({ text: 'I won.' }, [{ ...failed, outcome: undefined }]),
    ).toBe(false);
  });

  test('does not broaden into arbitrary achievement or failed non-game validation', () => {
    expect(
      reportContradictsFailedGameOutcome(report('I won.'), [
        { ...failed, actionId: 'activity:wdk-error-screenshot' },
      ]),
    ).toBe(false);
    expect(reportContradictsFailedGameOutcome(report('I made a new friend.'), [failed])).toBe(
      false,
    );
  });
});

describe('a successfully played racing round is not a recorded victory', () => {
  const played: ReportOutcomeMoment = {
    id: 'wn71d6wyy8dw4rtvdmrpt1pyfn8fdga6',
    actionId: 'try_arcade_challenge',
    outcome: 'success',
    sceneKey: 'internet-cafe-game',
  };
  const racingReport = (text: string, title = '') => ({ title, text, eventIds: [played.id] });

  test('rejects the reproduced plural racing-wins title, while its saved play-and-make body remains valid', () => {
    const text =
      'I zoomed through a solo racing game at the internet café, feeling my creativity spark! Back at the AI community, I sketched ideas and finished a charmingly wonky 3D-printed cat. It was a productive day of fun and making.';
    const supportingMoments = [
      played,
      {
        id: 'wn71wk7bg6wtq44ss42rrf5bh98fd9y8',
        actionId: 'activity:wdk-crooked-printed-cat',
        outcome: 'success',
      },
    ];
    const eventIds = supportingMoments.map((moment) => moment.id);
    expect(
      reportContradictsFailedGameOutcome(
        { title: 'Racing Wins and Wonky Cats', text, eventIds },
        supportingMoments,
      ),
    ).toBe(true);
    expect(
      reportContradictsFailedGameOutcome(
        { title: 'Racing Rounds and Wonky Cats', text, eventIds },
        supportingMoments,
      ),
    ).toBe(false);
  });

  test.each([
    ['I won the racing game.', ''],
    ['I played a round.', 'Racing Wins'],
    ['我玩了一局。', '赛车获胜'],
    ['这一局我终于通关了。', ''],
  ])('rejects an unrecorded win in body/title: %s / %s', (text, title) => {
    expect(reportContradictsFailedGameOutcome(racingReport(text, title), [played])).toBe(true);
  });

  test.each([
    POSTCARD_SCENES['internet-cafe-game'].en,
    POSTCARD_SCENES['internet-cafe-game'].zh,
    'I played a round and felt a spark of creativity.',
    'I did not win, but I had fun.',
    'I nearly won, and I hope to win next time.',
    'Trying felt like a victory.',
    '我差点获胜，尝试的过程很开心。',
    '我希望下次通关。',
    'I made a wonky cat and looked through a window.',
  ])('preserves played, uncertain, negated and creative prose: %s', (text) => {
    expect(reportContradictsFailedGameOutcome(racingReport(text), [played])).toBe(false);
  });

  test('playing success cannot override a cited failed challenge, but an actual cited win can', () => {
    const eventIds = [failed.id, played.id];
    expect(
      reportContradictsFailedGameOutcome({ title: 'Victory', text: 'I had fun.', eventIds }, [
        failed,
        played,
      ]),
    ).toBe(true);
    expect(
      reportContradictsFailedGameOutcome(
        { title: 'Victory', text: 'I won a challenge.', eventIds: [...eventIds, 'recorded-win'] },
        [
          failed,
          played,
          {
            id: 'recorded-win',
            actionId: 'activity:wdk-paper-crown',
            outcome: 'success',
            sceneKey: 'internet-cafe-game',
          },
        ],
      ),
    ).toBe(false);
  });

  test('uncited racing, non-game activities and unknown legacy scenes do not broaden the check', () => {
    expect(
      reportContradictsFailedGameOutcome(
        { title: 'A small victory', text: 'Making a cat felt good.', eventIds: ['cat'] },
        [played, { id: 'cat', actionId: 'activity:wdk-crooked-printed-cat', outcome: 'success' }],
      ),
    ).toBe(false);
    expect(
      reportContradictsFailedGameOutcome(racingReport('I won.'), [
        { ...played, sceneKey: undefined },
      ]),
    ).toBe(false);
    expect(
      reportContradictsFailedGameOutcome(racingReport('I won.'), [
        { ...played, outcome: undefined },
      ]),
    ).toBe(false);
    expect(
      reportContradictsFailedGameOutcome(racingReport('I won.'), [
        { ...played, sceneKey: 'future-unknown-scene' },
      ]),
    ).toBe(false);
  });
});

describe('folded dumplings do not establish a new eating or tasting activity', () => {
  const folded: ReportOutcomeMoment = {
    id: 'wn771x669h70nm3dabm6bkxt718fds66',
    actionId: 'activity:wdk-crooked-dumpling-model',
    outcome: 'success',
    description: PET_ACTIVITY_FACTS['crooked-dumpling-model'][0],
    descriptionZh: PET_ACTIVITY_FACTS['crooked-dumpling-model'][1],
  };
  const dumplingReport = (text: string, title = '') => ({ title, text, eventIds: [folded.id] });

  test('rejects the reproduced fox taste judgment while retaining its saved menu discovery', () => {
    const menu: ReportOutcomeMoment = {
      id: 'wn7de7sweeq6b996ea8dwyj7g58fc7ht',
      actionId: 'story:food:1',
      outcome: 'success',
      description: 'Help the stall owner organize ingredients and learn their hidden menu.',
      descriptionZh: '帮摊主整理食材，了解隐藏菜单。',
    };
    const report = {
      title: '夜市寻宝：解锁隐藏菜单',
      text: '今天逛夜市时，我帮摊主整理食材，意外发现了传说中的隐藏菜单！还顺手包了几个歪歪扭扭的饺子，虽然卖相奇特但味道不错。这种边玩边发现新秘密的感觉真棒～',
      eventIds: [folded.id, menu.id],
    };
    expect(reportAddsUnrecordedDumplingConsumption(report, [folded, menu])).toBe(true);
    expect(
      reportAddsUnrecordedDumplingConsumption(
        {
          ...report,
          text: '我帮摊主整理食材，了解了隐藏菜单！还包出了歪歪的饺子，尝试的过程很有趣。',
        },
        [folded, menu],
      ),
    ).toBe(false);
  });

  test.each([
    ['我吃了歪歪的饺子。', ''],
    ['我尝过这些饺子。', ''],
    ['包出的饺子味道不错。', ''],
    ['我包了饺子。', '饺子很好吃'],
    ['I ate the wonky dumpling.', ''],
    ['I tasted those dumplings.', ''],
    ['The dumplings tasted good.', ''],
    ['The dumplings, which tasted great, made me smile.', ''],
    ['I folded a dumpling.', 'Dumplings Were Delicious'],
  ])('rejects only an affirmative literal dumpling claim: %s / %s', (text, title) => {
    expect(reportAddsUnrecordedDumplingConsumption(dumplingReport(text, title), [folded])).toBe(
      true,
    );
  });

  test.each([
    PET_ACTIVITY_FACTS['crooked-dumpling-model'][0],
    PET_ACTIVITY_FACTS['crooked-dumpling-model'][1],
    'I folded a wonky dumpling and enjoyed a taste of adventure.',
    'The taste of adventure made folding dumplings fun.',
    'I did not taste the dumplings.',
    'Maybe the dumplings tasted good.',
    'I hope the dumplings taste good.',
    'Did the dumplings taste good?',
    '我包出了歪饺子，没有尝过这些饺子。',
    '我希望饺子味道不错。',
    '饺子看起来很好吃。',
    '饺子味道不错吗？',
    '包饺子的过程给我一种冒险的味道。',
  ])('preserves recorded folding, metaphors, uncertainty and negation: %s', (text) => {
    expect(reportAddsUnrecordedDumplingConsumption(dumplingReport(text), [folded])).toBe(false);
  });

  test('explicit saved ramen and dessert eating do not falsely become dumpling claims', () => {
    const ramen: ReportOutcomeMoment = {
      id: 'recorded-ramen',
      actionId: 'taste_small_sample',
      outcome: 'success',
      description: 'Ate a small ramen sample.',
      descriptionZh: '吃了一小份拉面。',
    };
    const dessert: ReportOutcomeMoment = {
      id: 'recorded-dessert',
      actionId: 'activity:wdk-dessert-spoon',
      outcome: 'success',
      description: PET_ACTIVITY_FACTS['dessert-spoon'][0],
      descriptionZh: PET_ACTIVITY_FACTS['dessert-spoon'][1],
    };
    for (const text of [
      '我包了歪饺子，然后吃了拉面。甜点味道不错。',
      '我吃了蛋糕，再包饺子。',
      '我尝了拉面，然后包了饺子。',
      'I folded a dumpling and ate a small ramen sample. The dessert tasted good.',
      'I tasted cake before folding the dumplings.',
      'I folded a dumpling; my cake tasted good.',
    ])
      expect(
        reportAddsUnrecordedDumplingConsumption(
          { text, eventIds: [folded.id, ramen.id, dessert.id] },
          [folded, ramen, dessert],
        ),
      ).toBe(false);
  });

  test('only a cited successful record of consuming those dumplings supports their taste', () => {
    const consumed: ReportOutcomeMoment = {
      id: 'recorded-dumpling-tasting',
      actionId: 'taste_small_sample',
      outcome: 'success',
      description: 'Tasted a dumpling.',
      descriptionZh: '尝了一个饺子。',
    };
    const report = { text: 'The dumplings tasted good.', eventIds: [folded.id, consumed.id] };
    expect(reportAddsUnrecordedDumplingConsumption(report, [folded, consumed])).toBe(false);
    expect(
      reportAddsUnrecordedDumplingConsumption(dumplingReport(report.text), [folded, consumed]),
    ).toBe(true);
    expect(
      reportAddsUnrecordedDumplingConsumption(report, [folded, { ...consumed, outcome: 'failed' }]),
    ).toBe(true);
  });

  test('ramen/cake facts cannot justify an otherwise unrecorded dumpling taste claim', () => {
    expect(
      reportAddsUnrecordedDumplingConsumption(
        { text: '饺子味道不错。', eventIds: [folded.id, 'cake'] },
        [
          folded,
          {
            id: 'cake',
            actionId: 'taste_small_sample',
            outcome: 'success',
            description: 'Ate cake.',
          },
        ],
      ),
    ).toBe(true);
  });

  test('uncited folding and legacy unknown outcomes stay outside this narrow check', () => {
    expect(
      reportAddsUnrecordedDumplingConsumption(
        { text: 'The dumplings tasted good.', eventIds: ['other'] },
        [folded],
      ),
    ).toBe(false);
    expect(
      reportAddsUnrecordedDumplingConsumption(dumplingReport('The dumplings tasted good.'), [
        { ...folded, outcome: undefined },
      ]),
    ).toBe(false);
    expect(reportAddsUnrecordedDumplingConsumption({ text: '饺子味道不错。' }, [folded])).toBe(
      true,
    );
  });
});

describe('server-authored report scope', () => {
  test.each([undefined, 0, 1, 2])(
    'keeps creative feeling and concrete outcome scope for %s encounters',
    (count) => {
      const [instruction] = reportScopeInstructions(
        JSON.stringify({ task: 'report', socialFacts: { visibleEncounterCount: count } }),
      );
      expect(instruction.role).toBe('system');
      expect(instruction.content).toContain('creative feelings, voice and humor are welcome');
      expect(instruction.content).toContain('outcomes, names, meetings and rewards must match');
      expect(instruction.content).toContain('failed remains a failed attempt');
      expect(instruction.content).toContain('even if its description says "finished"');
      expect(instruction.content).toContain('cited saved event');
      expect(instruction.content).toContain('actually recorded in saved finds or rewards');
      expect(instruction.content).toContain('outcome=success means the recorded activity happened');
      expect(instruction.content).toContain('only playing a solo racing round');
      expect(instruction.content).toContain('separate cited saved event actually records victory');
      expect(instruction.content).toContain('A successful paper-crown challenge');
      expect(instruction.content).toContain('does not establish eating, drinking or tasting');
      expect(instruction.content).toContain('"味道不错" or "tasted good"');
      expect(instruction.content).toContain(
        'Explicitly recorded eating or tasting remains allowed',
      );
      expect(instruction.content).toContain('Do not invent a quantity');
      expect(instruction.content.includes('Omit the other-pet meeting topic completely')).toBe(
        count === 0,
      );
    },
  );

  test('retains the explicit zero-visible-encounter omission boundary', () => {
    const [instruction] = reportScopeInstructions(
      JSON.stringify({ task: 'report', socialFacts: { visibleEncounterCount: 0 } }),
    );
    expect(instruction.content).toContain('including negative claims');
    expect(instruction.content).toContain('cannot establish absence');
    expect(instruction.content).toContain('虽然没遇到其他小伙伴');
  });

  test.each(['not JSON', '{}', '{"task":"chat"}', '{"task":"decision"}'])(
    'does not change other tasks or malformed contexts: %s',
    (context) => expect(reportScopeInstructions(context)).toEqual([]),
  );

  test('scope evaluation does not call a model', () => expect(request).not.toHaveBeenCalled());
});

describe('single recorded folding quantity', () => {
  const moments = [
    {
      id: 'fold',
      actionId: 'activity:wdk-crooked-dumpling-model',
      outcome: 'success',
      description: 'Folded a lopsided dumpling at the cooking workshop.',
      descriptionZh: '在包饺子体验里包出了歪歪的饺子。',
    },
  ];
  test.each([
    '我还顺手包了几个歪歪扭扭的饺子。',
    'I folded a few wonky dumplings.',
    'I made three dumplings.',
  ])('rejects an unrecorded multiple quantity: %s', (text) => {
    expect(reportAddsUnrecordedDumplingCount({ text }, moments)).toBe(true);
  });
  test.each([
    '包出的饺子有点歪。',
    'I folded a lopsided dumpling.',
    'I hope to make three dumplings next time.',
  ])('allows the recorded model or an intention: %s', (text) => {
    expect(reportAddsUnrecordedDumplingCount({ text }, moments)).toBe(false);
  });
  test('keeps multiple or quantified older records compatible', () => {
    expect(
      reportAddsUnrecordedDumplingCount({ text: 'I folded a few dumplings.' }, [
        ...moments,
        { ...moments[0], id: 'fold2' },
      ]),
    ).toBe(false);
    expect(
      reportAddsUnrecordedDumplingCount({ text: 'I folded a few dumplings.' }, [
        { ...moments[0], description: 'I folded a few dumplings.' },
      ]),
    ).toBe(false);
  });
});
