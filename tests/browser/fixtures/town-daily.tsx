// Visual/interaction fixture only. Never imported by the application or written to its backend.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { TownDailyEditionView } from '../../../shared/townDaily';
import {
  TownDailyPaper,
  type TownDailyStatus,
} from '../../../src/components/game-shell/TownDailyPaper';
import '../../../src/index.css';

const params = new URLSearchParams(location.search);
const language = params.get('lang') === 'en' ? 'en' : 'zh';
document.documentElement.lang = language;
const words = (zh: string, en: string) => ({ zh, en });
const paragraphs = (zh: string[], en: string[]) => ({ zh, en });
const sample: TownDailyEditionView = {
  id: 'fixture-edition',
  dateKey: '2026-09-28',
  publishedAt: Date.parse('2026-09-28T20:03:00+08:00'),
  participants: ['resident:jiahao', 'resident:baiyizhou', 'resident:linxing'],
  title: words('谁是联合创始人？', 'Who is the co-founder?'),
  headline: {
    kicker: words('嘉豪的创业计划', 'Jiahao’s startup plans'),
    title: words('嘉豪的 Demo 迎来首次测试', 'Jiahao’s demo gets its first test'),
    subtitle: words('发现两处问题，约定明天继续', 'Two problems found. Another test agreed.'),
    paragraphs: paragraphs(
      [
        '摆摆今天完成了嘉豪 AI Demo 的首次试用，指出两个问题，并在晚间讨论中同意次日继续测试十分钟。',
        '测试原本只是一次体验。嘉豪却提前把摆摆当作团队成员，对方随后澄清了自己的参与范围。醒姐也提醒他，合作身份需要先得到本人同意。',
        '截至当晚，双方只约定了下一次测试，尚未达成合伙安排。嘉豪准备继续修改产品，后续进展有待观察。',
      ],
      [
        'Baibai tried Jiahao’s AI demo today, identified two problems, and agreed during the evening conversation to test it for another ten minutes tomorrow.',
        'What began as a quick trial turned awkward when Jiahao introduced his tester as a team member. Baibai clarified the limits of his involvement. Xing reminded Jiahao that a partnership needs both people’s agreement.',
        'By the end of the evening, they had agreed only to another test. No partnership has been established. Jiahao plans to keep working on the product.',
      ],
    ),
  },
  briefs: [
    {
      kicker: words('校园日常', 'Around campus'),
      title: words('小许分享了他的晚霞照片', 'Xuyan shares his sunset photographs'),
      paragraphs: paragraphs(
        [
          '小许把最近拍下的晚霞照给唐蜜看了。唐蜜看完表示，还想看看同一地点的其他照片。小许没有马上答应，但也没有把相册收起来。',
        ],
        [
          'Xuyan showed Tangmi a recent sunset photo. She wanted to see more pictures from the same spot. He did not promise anything, but did not put the album away either.',
        ],
      ),
    },
    {
      kicker: words('研究近况', 'Research notes'),
      title: words('醒姐修改了论文摘要', 'Xing revises her abstract'),
      paragraphs: paragraphs(
        [
          '补做一组实验后，醒姐发现结果没有预想中稳定。她删去了摘要里一处过强的表述，准备核对剩下的数据。论文还在修改中，尚未投稿。',
        ],
        [
          'After another experiment, Xing found the results less stable than expected. She removed an overconfident claim from the abstract and plans to check the remaining data. The paper is still a draft.',
        ],
      ),
    },
  ],
  messages: [
    {
      residentKey: 'resident:jiahao',
      text: words(
        '摆摆今天帮我测了 Demo。\n技术合伙人有了。',
        'Baibai tested my demo today.\nFound my technical co-founder.',
      ),
    },
    {
      residentKey: 'resident:baiyizhou',
      text: words('我什么时候答应的？', 'When did I agree to that?'),
    },
    {
      residentKey: 'resident:linxing',
      text: words('先把合伙人这三个字删了。', 'Start by deleting “co-founder”.'),
    },
    {
      residentKey: 'resident:jiahao',
      text: words('那明天再给我十分钟？', 'Then can I have ten more minutes tomorrow?'),
    },
    {
      residentKey: 'resident:baiyizhou',
      text: words('十分钟。别又拉我听融资计划。', 'Ten minutes. No fundraising pitch this time.'),
    },
  ],
};
if (params.get('cast') === '5') sample.participants.push('resident:xuyan', 'resident:tangmi');
if (params.has('long')) {
  sample.messages = Array.from({ length: 15 }, (_, i) => sample.messages[i % 5]);
  sample.headline.paragraphs.zh.push(...sample.headline.paragraphs.zh);
  sample.headline.paragraphs.en.push(...sample.headline.paragraphs.en);
}
if (params.has('no-briefs')) sample.briefs = [];
function Fixture() {
  const [open, setOpen] = useState(true);
  const [day, setDay] = useState(sample.dateKey);
  const [older, setOlder] = useState(false);
  const status = (params.get('state') ?? 'ready') as TownDailyStatus;
  const dates = ['2026-09-28', '2026-09-27', ...(older ? ['2026-09-26'] : [])].map((dateKey) => ({
    id: dateKey,
    dateKey,
  }));
  return (
    <>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: 'url(/ai-town/assets/tsinghua/tsinghua_core_night_v2.png) center / cover',
          zIndex: -1,
        }}
      />
      <button type="button" onClick={() => setOpen(true)} style={{ padding: 16 }}>
        Open Town Daily
      </button>
      {open && (
        <TownDailyPaper
          language={language}
          edition={status === 'ready' ? { ...sample, id: day, dateKey: day } : null}
          status={status}
          editions={status === 'ready' ? dates : []}
          canLoadMore={!older}
          onLoadMore={() => setOlder(true)}
          onSelectEdition={setDay}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Fixture />
  </React.StrictMode>,
);
