import { assertTownAgency } from './townDailyAgency';

test.each([
  '小许在论坛确认曾与树影读者聊过角度。',
  '小许在论坛澄清照片还没拍。',
  '小许在论坛写道照片再缓缓。',
  'Xuyan confirmed the conversation on the forum.',
  'Xuyan clarified his answer in the forum thread.',
  '他在论坛里要求的数据和承重报告都没出现。',
  '福尔摩斯此前在论坛里请求承重报告。',
  'The data and load-bearing reports he requested on the forum never appeared.',
  'Sherlock Holmes requested a load-bearing report on the forum.',
  'Elon Musk had asked for the report in the forum thread.',
  'Holmes requested no reports on the forum. Elon Musk requested a report on the forum.',
])('rejects invented NPC Forum confirmations as authored actions: %s', (text) => {
  expect(() => assertTownAgency({ text }, ['树影读者'])).toThrow(
    'TOWN_DAILY_INVENTED_FORUM_ACTION',
  );
});

test.each([
  '小许在夜聊提到曾与树影读者聊过角度。',
  '小许看到树影读者在论坛提出的阅读散步想法。',
  '树影读者在论坛提出想散步聊书，尚未组织活动。',
  'Xuyan remembered his private conversation during Night Chat.',
  '福尔摩斯在夜聊里要求承重报告。',
  '他想在论坛里请求报告，但没有发帖。',
  '他在论坛里没有要求承重报告。',
  '小许看到树影读者在论坛提出的承重报告请求。',
  'Sherlock Holmes asked for evidence during Night Chat.',
  'Sherlock Holmes will request a report on the forum.',
  'Holmes did not request a report on the forum.',
  'Holmes requested no reports on the forum.',
])('allows source-bound discussion without inventing a new post: %s', (text) => {
  expect(() => assertTownAgency({ text }, ['树影读者'])).not.toThrow();
});

test.each([
  '马斯克已经把报告上传到服务器。',
  '我把方案发送给学生了。',
  'Elon Musk uploaded the report to the server.',
  'Sherlock Holmes has sent a file to the student.',
  'Elon Musk uploaded no files to the server. Sherlock Holmes sent the file to the student.',
  '我把报告整理好了，但没有发送给学生。他把报告发送给学生了。',
])('rejects claimed external software writes: %s', (text) => {
  expect(() => assertTownAgency({ text }, [])).toThrow('TOWN_DAILY_PLAYER_AGENCY');
});

test.each([
  '马斯克画了自己的草图，还做了一个玩具模拟。',
  '马斯克打算把报告上传到服务器，还没动手。',
  'Elon Musk ran his own toy simulation and revised a sketch.',
  'Elon Musk would like to upload a report, but has not done so.',
  'Elon Musk uploaded no files to the server.',
  'Sherlock Holmes sent nothing to the student.',
  '我把报告整理好了，但没有发送给学生。',
])('preserves fictional sketches and uncompleted plans: %s', (text) => {
  expect(() => assertTownAgency({ text }, [])).not.toThrow();
});

test.each([
  '她打开投稿系统看了一眼目标期刊的要求，把草稿另存为待讨论版本。',
  '林醒已经登录了目标期刊的投稿平台。',
  'She opened the submission system to check the target journal requirements.',
  'Xing had logged into the journal submission portal.',
])('rejects unrecorded external submission-system access: %s', (text) => {
  expect(() => assertTownAgency({ text }, [])).toThrow('TOWN_DAILY_PLAYER_AGENCY');
});

test.each([
  '林醒把自己的草稿另存为待讨论版本。',
  '她准备打开投稿系统，还没登录。',
  '她没有打开投稿系统。',
  '她打开了自己画的玩具投稿系统草图。',
  '她打开草稿，记下以后要查看投稿系统的问题。',
  'Xing saved her own local draft as a discussion version.',
  'She plans to open the submission system later.',
  'She did not open the submission system.',
  'She opened her own toy submission system sketch.',
  'She opened a notebook to sketch a submission system.',
  'She opened no submission system.',
])('allows draft saving, toy sketches and unperformed lookup plans: %s', (text) => {
  expect(() => assertTownAgency({ text }, [])).not.toThrow();
});
