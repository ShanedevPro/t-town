import { assertTownChatNovelty, remainingNightChatAnecdotes } from './townDailyChatNovelty';
const first =
  '袖口带风？福尔摩斯，你是在写小说还是在查案？我刚才只是烦躁地挥手。别拿这种玄学推理拖住我，我要去实验室确认抽屉状态，找不到卡我就认栽，总比在这听你编故事强。';
const nearCopy =
  '福尔摩斯，你那“袖口带风”的推论比灰尘还虚。我刚才只是烦躁挥手，哪有什么空气动力学证据？别拿这种玄学拖住我。我要去实验室确认抽屉状态，找不到卡我就认栽，总比在这听你编故事强。';
const history = [{ residentKey: 'resident:linxing', text: first }];
test.each([first, nearCopy])('rejects the reproduced complete contribution near-copy', (text) => {
  expect(() => assertTownChatNovelty(text, 'resident:linxing', history)).toThrow(
    'TOWN_DAILY_REPEATED_CONTRIBUTION',
  );
});
test.each([
  '我去实验室看看。抽屉里如果没有校园卡，下一步再问失物招领，不必先假定谁拿走了。',
  '福尔摩斯，别再分析袖口了。你刚才提到椅背，我想先确认那里有没有实际留下的痕迹。',
  '我还是想找回卡。',
])('allows recurring goals with a new observation or short reply', (text) => {
  expect(() => assertTownChatNovelty(text, 'resident:linxing', history)).not.toThrow();
});
test('does not conflate one speaker with another', () => {
  expect(() => assertTownChatNovelty(nearCopy, 'resident:xuyan', history)).not.toThrow();
});

test('removes only previously introduced own authors, retaining separate source ownership', () => {
  const sources = [
    { nickname: '树影读者', student: 'a' },
    { nickname: 'Quiet Reader', student: 'b' },
  ];
  const messages = [
    { residentKey: 'resident:xuyan', text: '树影读者问过角度，我想先看看光线。' },
    { residentKey: 'resident:linxing', text: 'Quiet Reader也提到阅读散步。' },
  ];
  expect(remainingNightChatAnecdotes(sources, 'resident:xuyan', messages)).toEqual([sources[1]]);
  expect(sources).toHaveLength(2);
  expect(remainingNightChatAnecdotes(sources, 'resident:daiyu', messages)).toEqual(sources);
});
