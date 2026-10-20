import { campusResidents } from '../../data/campusResidents';
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const residentNames = campusResidents
  .flatMap((r) => [r.name, r.fullName])
  .map(escape)
  .join('|');
const englishResidentNames = [
  'Jiahao',
  'Xuyan',
  'Tangmi',
  'Baibai',
  'Bai Yizhou',
  'Linxing',
  'Xing',
  'Elon Musk',
  'Musk',
  'Sherlock Holmes',
  'Holmes',
  'Lin Daiyu',
  'Sun Wukong',
]
  .map(escape)
  .join('|');
const npcActor = `(?:${residentNames}|我|他|她|自己)`;
const englishNpcActor = `(?:${englishResidentNames}|I|he|she|they|resident|NPC)`;
// These are deliberately narrow, fail-closed checks for concrete authored-action claims.
// Requests, plans and questions still require the prompt's source-attribution rules.
const npcForumWrite = new RegExp(
  `${npcActor}(?:离开后|随后|后来|此前|先前|当时|曾经|已经|曾|已|也|又|还|则){0,3}(?:在(?:公开帖|论坛|帖子)(?:里|上|下)?(?:又|也|还|曾|已经|已)?(?:补一句|补了|回复|回帖|发帖|留言|发布|确认|澄清|补充|写道|要求|请求|索要|征集|提出)|发(?:了|出)?(?:一条|一个|个)?(?:帖子|回复|评论))`,
);
const englishForumWrite = new RegExp(
  `\\b${englishNpcActor}\\s+(?:(?:then|later|also|had|has|already)\\s+){0,3}(?:posted|replied|commented|published|confirmed|clarified|stated|requested|asked|demanded)\\b[^.!?\\n]{0,100}\\b(?:forum|thread|post|comment)\\b`,
  'i',
);
const npcExternalLookup = new RegExp(
  `${npcActor}(?:已经|已|刚刚|刚|随后|接着|又|也|还)?(?:打开|登录|登入|访问|查阅)(?:了)?(?:这个|该|目标期刊的|期刊的|目标|外部|在线|真实|自己(?:画的|做的)|虚构|模拟|玩具|纸上|草图){0,4}(?:投稿系统|投稿平台|期刊网站|外部网站)`,
  'g',
);
const englishExternalLookup = new RegExp(
  `\\b${englishNpcActor}\\s+(?:(?:has|had|just|already|then)\\s+){0,3}(?:opened|logged into|accessed|visited|consulted)\\s+(?:(?:the|a|an|her|his|my|own|toy|fictional|mock|sketched|online|external|real|target|journal|journal's)\\s+){0,6}(?:submission (?:system|portal|platform)|journal website|external website)\\b`,
  'gi',
);
export function assertTownAgency(input: unknown, studentNicknames: string[]) {
  const strings: string[] = [];
  const collect = (value: unknown, depth: number) => {
    if (depth > 6) throw new Error('TOWN_DAILY_KEYS');
    if (typeof value === 'string') strings.push(value);
    else if (Array.isArray(value)) for (const item of value) collect(item, depth + 1);
    else if (value && typeof value === 'object')
      for (const [key, item] of Object.entries(value))
        if (key !== 'residents' && key !== 'residentKey') collect(item, depth + 1);
  };
  collect(input, 0);
  const names = ['玩家', '学生', ...studentNicknames.filter((n) => n.length >= 2 && n.length <= 80)]
    .map(escape)
    .join('|');
  const studentAction = new RegExp(
    `(?:${names})[^。！？!?\\n]{0,6}(?:同意了|答应了|承诺了|参加了|加入了|报名了|签署了|提交了|完成了|已经决定)`,
  );
  const englishStudentAction = new RegExp(
    `\\b(?:player|student|${
      studentNicknames
        .filter((n) => /^[a-z][a-z ]{1,40}$/i.test(n))
        .map(escape)
        .join('|') || 'student'
    })\\s+(?:has\\s+|had\\s+)?(?:agreed|promised|joined|enrolled|signed|submitted|completed)\\b`,
    'i',
  );
  // Actual remote writes are different from an NPC-owned sketch or toy simulation.
  const npcRemoteWrite = new RegExp(
    `${npcActor}(?:已经|已|刚刚|刚|随后|接着)?(?:把|将)[^。！？!?\\n]{1,48}(?:上传|发送|提交)(?:了)?(?:到|至|给)(?:论坛|群聊|服务器|平台|系统|${names})`,
  );
  const englishRemoteWrite = new RegExp(
    `\\b${englishNpcActor}\\s+(?:(?:has|had|just|already|then)\\s+){0,3}(?:uploaded|sent|deployed|submitted)\\b[^.!?\\n]{0,100}\\b(?:server|production|platform|player|student|account)\\b`,
    'i',
  );
  const positiveEnglishAction = (pattern: RegExp, text: string) => {
    for (const match of text.matchAll(new RegExp(pattern.source, 'gi')))
      if (!/\b(?:no|nothing|none)\b/i.test(match[0])) return true;
    return false;
  };
  for (const text of strings) {
    const externalLookup = [...text.matchAll(npcExternalLookup)].some(
      (match) =>
        !/(?:玩具|虚构|模拟|纸上|草图)[^。！？!?\n]{0,18}(?:投稿系统|投稿平台|期刊网站|外部网站)/u.test(
          match[0],
        ),
    );
    const externalEnglishLookup = [...text.matchAll(englishExternalLookup)].some(
      (match) =>
        !/\b(?:no|nothing|none)\b/i.test(match[0]) &&
        !/\b(?:toy|fictional|mock|sketched)\b[^.!?\n]{0,45}\b(?:submission|website)\b/i.test(
          match[0],
        ),
    );
    if (externalLookup || externalEnglishLookup) throw new Error('TOWN_DAILY_PLAYER_AGENCY');
    const outboundContact = [
      ...text.matchAll(new RegExp(`(?:发给|发送给|私信了|联系了)(?:${names})`, 'g')),
    ].some((match) => !/(?:没有|未|没|不曾)$/u.test(text.slice(0, match.index)));
    if (
      /(?:翻|扒|挖|查|读|搜|爬)[^。！？!?\n]{0,30}(?:历史帖|历史发帖|过往帖子)|\b(?:scraped|searched|browsed|dug through|read through)\b[^.!?\n]{0,65}\b(?:historical|past|previous) posts\b/i.test(
        text,
      ) ||
      outboundContact ||
      /\b(?:I|he|she|Jiahao|resident)\s+(?:am |has |had )?(?:sending|sent|messaged|contacted)\b[^.!?\n]{0,50}\b(?:player|student|Xiaohe|Xiaohé)\b/i.test(
        text,
      )
    )
      throw new Error('TOWN_DAILY_PLAYER_AGENCY');
    if (npcForumWrite.test(text) || positiveEnglishAction(englishForumWrite, text))
      throw new Error('TOWN_DAILY_INVENTED_FORUM_ACTION');
    const remoteWrite = [...text.matchAll(new RegExp(npcRemoteWrite.source, 'g'))].some(
      (match) => !/(?:没有|未|没|不曾)(?:上传|发送|提交)/u.test(match[0]),
    );
    if (
      studentAction.test(text) ||
      englishStudentAction.test(text) ||
      remoteWrite ||
      positiveEnglishAction(englishRemoteWrite, text) ||
      /(?:系统|平台|服务器)(?:已经|已|自动)(?:发送|发布|更新|保存|修改)|\b(?:system|server|platform) (?:has|automatically) (?:sent|published|updated|saved|modified)\b/i.test(
        text,
      )
    )
      throw new Error('TOWN_DAILY_PLAYER_AGENCY');
  }
}
