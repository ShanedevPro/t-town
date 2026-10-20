import i18n from '../../i18n';

// Copy for the card browsing and publishing flow. User-written content is never translated.
const english: Record<string, string> = {
  信号广场: 'Signal Square',
  广场: 'Board',
  消息: 'Messages',
  我的卡片: 'My card',
  制作卡片: 'Create card',
  这里还很安静: 'A quiet moment in the square',
  '先制作自己的卡片，准备好了再公开。': 'Create your card first. Share it when you are ready.',
  查看全部卡片: 'View all cards',
  发布卡片: 'Post a card',
  校园同学: 'Student',
  'THU 校园': 'THU Campus',
  校园范围: 'Campus',
  'THU＋PKU（筹备中）': 'THU + PKU (Coming soon)',
  找搭子: 'Find a buddy',
  兴趣活动: 'Activities',
  学习求职: 'Study & careers',
  认识同学: 'Meet students',
  '运动、吃饭、旅行': 'Sports, food, travel',
  '游戏、看展、音乐': 'Games, exhibitions, music',
  '秋招、面试、自习': 'Jobs, interviews, study',
  '新生扩列、同乡同专业': 'New students, shared backgrounds',
  卡片类型: 'Card type',
  全部: 'All',
  正在收取信号: 'Loading cards',
  '稍等一下，信号台正在整理最新卡片。': 'Fetching the latest cards.',
  这个分类还没有新卡片: 'No cards in this category yet',
  '换个分类看看，或者发布第一张校园需求卡片。': 'Try another category or post the first card.',
  校园需求卡片: 'Campus cards',
  卡片分页: 'Card pages',
  上一页: 'Previous',
  下一页: 'Next',
  '← 返回卡片列表': '← Back to cards',
  选择一张卡片: 'Choose a card',
  '这里会显示完整介绍和私信申请入口。': 'Read the details and send a message request.',
  时间可再商量: 'Time to be agreed',
  你的卡片标题: 'Your card title',
  '简单写清楚你想找谁、一起做什么，以及大概的时间安排。':
    'Who would you like to meet, and what would you like to do?',
  你的校园昵称: 'Your nickname',
  '← 返回': '← Back',
  管理当前卡片: 'Manage your card',
  点亮你的校园需求: 'Find your people',
  制作你的卡片: 'Create your card',
  '1. 选择卡片类型': '1. Card type',
  '2. 标题': '2. Title',
  '例如：找一个秋招模拟面试搭子': 'e.g. Mock interview buddy',
  '3. 简单介绍': '3. Introduction',
  '说清楚你想一起做什么、希望怎么安排。公开卡片不要填写微信、手机号或外链。':
    'What would you like to do together? Keep contact details and links out of public cards.',
  '4. 选择标签（最多 3 个）': '4. Tags (up to 3)',
  '＋ 自定义': '+ Custom tag',
  输入标签: 'Enter a tag',
  添加: 'Add',
  已选标签: 'Selected tags',
  移除标签: 'Remove tag',
  '5. 方便时间（可选）': '5. Availability (optional)',
  之后再商量: 'Decide later',
  工作日白天: 'Weekdays',
  工作日晚间: 'Weekday evenings',
  周末: 'Weekends',
  时间灵活: 'Flexible',
  发布规则: 'Posting',
  '每人只有一张活跃卡片，7 天后自动过期。校园昵称、头像和学校会自动带入。':
    'One active card per person. Cards expire after 7 days. Your campus profile is included.',
  '保存并续期 7 天': 'Save & renew for 7 days',
  发布到信号广场: 'Post to Signal Square',
  暂停展示: 'Pause card',
  一键续期: 'Renew card',
  删除卡片: 'Delete card',
  '确定删除？已有聊天会保留。': 'Delete this card? Existing chats will remain.',
  确认删除: 'Confirm deletion',
  公开预览: 'Card preview',
  '这就是其他同学在六卡广场中看到的样子。': 'How your card appears to other students.',
  展示中: 'Active',
  已暂停: 'Paused',
  已过期: 'Expired',
  审核中: 'Under review',
  已隐藏: 'Hidden',
  刚刚: 'Just now',
  '请输入标签。': 'Enter a tag.',
  '标签最多 24 个字符。': 'Use up to 24 characters per tag.',
  '最多选择 3 个标签。': 'You can add up to 3 tags.',
  '这个标签已添加。': 'This tag is already selected.',
  '卡片已更新。': 'Card updated.',
  '卡片已发布。': 'Card posted.',
};

export function socialText(text: string) {
  return i18n.language?.startsWith('en') ? (english[text] ?? text) : text;
}

export function socialTagErrorText(code: string) {
  return socialText(
    code === 'limit'
      ? '最多选择 3 个标签。'
      : code === 'length'
        ? '标签最多 24 个字符。'
        : '请输入标签。',
  );
}
