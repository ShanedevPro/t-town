import { resources } from './resources';

describe('entry flow translations', () => {
  test('defines English and Chinese entry labels', () => {
    expect(resources.en.translation.entry.register).toBe('Register');
    expect(resources.zh.translation.entry.register).toBe('注册');
    expect(resources.en.translation.entry.enterTtown).toBe('Click to Enter');
    expect(resources.zh.translation.entry.enterTtown).toBe('点击进入');
    expect(resources.en.translation.entry.invitedEntry).toBe('Click to Enter');
    expect(resources.zh.translation.entry.invitedEntry).toBe('点击进入');
    expect(resources.en.translation.entry.statusComingSoon).toBe('Coming Soon');
    expect(resources.zh.translation.entry.statusComingSoon).toBe('即将开放');
    expect(resources.en.translation.entry.applyBeta).toBe('Apply for closed beta');
    expect(resources.zh.translation.entry.applyBeta).toBe('申请封测');
  });

  test('keeps canonical campus product names unchanged across languages', () => {
    expect(resources.en.translation.campus.thuTown).toBe('THU-Town');
    expect(resources.zh.translation.campus.thuTown).toBe('THU-Town');
    expect(resources.en.translation.campus.pkuTown).toBe('PKU-Town');
    expect(resources.zh.translation.campus.pkuTown).toBe('PKU-Town');
    expect(resources.en.translation.campus.bjfuTown).toBe('BJFU-Town');
    expect(resources.zh.translation.campus.bjfuTown).toBe('BJFU-Town');
    expect(resources.en.translation.campus.ustbTown).toBe('USTB-Town');
    expect(resources.zh.translation.campus.ustbTown).toBe('USTB-Town');
    expect(resources.en.translation.campus.beihangTown).toBe('Beihang-Town');
    expect(resources.zh.translation.campus.beihangTown).toBe('Beihang-Town');
    expect(resources.en.translation.campus.cauTown).toBe('CAU-Town');
    expect(resources.zh.translation.campus.cauTown).toBe('CAU-Town');
    expect(resources.en.translation.campus.blcuTown).toBe('BLCU-Town');
    expect(resources.zh.translation.campus.blcuTown).toBe('BLCU-Town');
    expect(resources.en.translation.campus.rucTown).toBe('RUC-Town');
    expect(resources.zh.translation.campus.rucTown).toBe('RUC-Town');
    expect(resources.en.translation.campus.buptTown).toBe('BUPT-Town');
    expect(resources.zh.translation.campus.buptTown).toBe('BUPT-Town');
    expect(resources.en.translation.campus.cugbTown).toBe('CUGB-Town');
    expect(resources.zh.translation.campus.cugbTown).toBe('CUGB-Town');
    expect(resources.en.translation.campus.harvardTown).toBe('Harvard-Town');
    expect(resources.zh.translation.campus.harvardTown).toBe('Harvard-Town');
    expect(resources.en.translation.campus.stanfordTown).toBe('Stanford-Town');
    expect(resources.zh.translation.campus.stanfordTown).toBe('Stanford-Town');
    expect(resources.en.translation.campus.mitTown).toBe('MIT-Town');
    expect(resources.zh.translation.campus.mitTown).toBe('MIT-Town');
    expect(resources.en.translation.campus.oxfordTown).toBe('Oxford-Town');
    expect(resources.zh.translation.campus.oxfordTown).toBe('Oxford-Town');
    expect(resources.en.translation.campus.cambridgeTown).toBe('Cambridge-Town');
    expect(resources.zh.translation.campus.cambridgeTown).toBe('Cambridge-Town');
    expect(resources.en.translation.campus.bnuTown).toBe('BNU-Town');
    expect(resources.zh.translation.campus.bnuTown).toBe('BNU-Town');
    expect(resources.en.translation.campus.bitTown).toBe('BIT-Town');
    expect(resources.zh.translation.campus.bitTown).toBe('BIT-Town');
    expect(resources.en.translation.campus.bjtuTown).toBe('BJTU-Town');
    expect(resources.zh.translation.campus.bjtuTown).toBe('BJTU-Town');
    expect(resources.en.translation.campus.uibeTown).toBe('UIBE-Town');
    expect(resources.zh.translation.campus.uibeTown).toBe('UIBE-Town');
    expect(resources.en.translation.campus.cufeTown).toBe('CUFE-Town');
    expect(resources.zh.translation.campus.cufeTown).toBe('CUFE-Town');
  });

  test('defines grouped campus preview copy', () => {
    expect(resources.en.translation.entry.previewGroupLive).toBe('Live / Beta');
    expect(resources.zh.translation.entry.previewGroupLive).toBe('开放 / 测试');
    expect(resources.en.translation.entry.previewGroupBeijing).toBe('Beijing');
    expect(resources.zh.translation.entry.previewGroupBeijing).toBe('北京高校');
    expect(resources.en.translation.entry.previewGroupGlobal).toBe('Global');
    expect(resources.zh.translation.entry.previewGroupGlobal).toBe('世界名校');
    expect(resources.en.translation.entry.previewHarvardBody).toContain('Harvard');
    expect(resources.en.translation.entry.previewStanfordBody).toContain('Stanford');
    expect(resources.en.translation.entry.previewMitBody).toContain('MIT');
    expect(resources.zh.translation.entry.previewBnuBody).toContain('BNU-Town');
    expect(resources.zh.translation.entry.previewCufeBody).toContain('CUFE-Town');
  });

  test('translates academic fields by selected language', () => {
    expect(resources.en.translation.academicFields.engineering).toBe('Engineering');
    expect(resources.zh.translation.academicFields.engineering).toBe('工学');
  });

  test('defines bilingual game shell copy while keeping canonical names stable', () => {
    expect(resources.en.translation.gameShell.settings.language).toBe('Language');
    expect(resources.zh.translation.gameShell.settings.language).toBe('语言');
    expect(resources.en.translation.gameShell.dock.contacts).toBe('Contacts');
    expect(resources.zh.translation.gameShell.dock.contacts).toBe('通讯录');
    expect(resources.en.translation.campus.thuTown).toBe('THU-Town');
    expect(resources.zh.translation.campus.pkuTown).toBe('PKU-Town');
    expect(resources.en.translation.gameShell.issues.noVotes).toBe('No votes yet');
    expect(resources.zh.translation.gameShell.issues.noVotes).toBe('尚无投票');
    expect(resources.en.translation.gameShell.council.stageDecision).toBe('Decision');
    expect(resources.zh.translation.gameShell.council.stageDecision).toBe('决策');
    expect(resources.en.translation.gameShell.ranking.currentCampus).toBe('Your campus');
    expect(resources.zh.translation.gameShell.ranking.currentCampus).toBe('本校');
    expect(resources.en.translation.gameShell.bulletin.viewCouncil).toBe('View council');
    expect(resources.zh.translation.gameShell.bulletin.viewCouncil).toBe('查看校务会');
  });
});
