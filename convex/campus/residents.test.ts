import { campusResidents, findResident, getResidentDisplayName } from '../../data/campusResidents';
import { getActiveCampusNpcs, requireActiveCampusNpc, requireHistoricalCampusNpc } from './npcs';
import { buildThuPrivateNpcPrompt } from './privateNpcPrompt';
import { planResidentRoster } from './residentRoster';
import { resolveCharacterKey } from '../../data/characterCatalog';
import { readFileSync } from 'node:fs';

test('nine authoritative souls are fresh, isolated and bilingual-ready', () => {
  expect(new Set(campusResidents.map((r) => r.key)).size).toBe(9);
  for (const r of campusResidents) {
    expect(r.soul).toBe(
      readFileSync(
        new URL(`../../data/residents/${r.key.split(':')[1]}/soul.md`, import.meta.url),
        'utf8',
      ),
    );
    const prompt = buildThuPrivateNpcPrompt(r.key, 'en', { note: 'qa-note' });
    expect(prompt).toContain(r.soul);
    expect(prompt).toContain('qa-note');
    expect(prompt).toContain('"reply"');
    expect(prompt).toContain('Sticker catalog');
    expect(resolveCharacterKey('f1', r.key)).toBe(r.character);
    expect(r.zh.bio).toBeTruthy();
    expect(r.en.bio).toBeTruthy();
  }
});
test('unknown and retired THU identities never fall back to another character', () => {
  expect(getActiveCampusNpcs('thu_town')).toHaveLength(9);
  expect(() => requireActiveCampusNpc('thu_town', 'President')).toThrow('CHARACTER_RETIRED');
  expect(() => requireActiveCampusNpc('thu_town', 'resident:unknown')).toThrow();
  expect(requireHistoricalCampusNpc('thu_town', 'President').role).toBe('President');
  expect(findResident('President')).toBeUndefined();
  expect(() => requireActiveCampusNpc('pku_town', 'resident:jiahao')).toThrow();
});
test('resident UI names use full names while preserving nickname identities and old records', () => {
  expect(getActiveCampusNpcs('thu_town').map((npc) => npc.name)).toEqual([
    '陈嘉豪',
    '许言',
    '唐蜜',
    '白一舟',
    '林醒',
    '马斯克',
    '福尔摩斯',
    '林黛玉',
    '孙悟空',
  ]);
  expect(findResident('resident:baiyizhou')?.name).toBe('摆摆');
  expect(getResidentDisplayName('resident:xuyan', '小许')).toBe('许言');
  expect(getResidentDisplayName(undefined, '小许')).toBe('小许');
  expect(getResidentDisplayName('resident:unknown', 'Old character')).toBe('Old character');
  expect(getResidentDisplayName('President', '校长')).toBe('校长');
});
test('roster planning leaves unrelated actors, human accounts and other universities alone', () => {
  const agents = [
    { id: 'a:1', playerId: 'p:1' },
    { id: 'a:2', playerId: 'p:2' },
    { id: 'a:3', playerId: 'p:3' },
  ];
  const descriptions = [
    { playerId: 'p:1', name: 'Pet', governanceRole: 'pet' },
    { playerId: 'p:2', name: 'Player', governanceRole: 'President', universityId: 'thu_town' },
    { playerId: 'p:3', name: 'Other', governanceRole: 'President', universityId: 'pku_town' },
  ];
  expect(planResidentRoster(agents, descriptions, new Set(['p:2'])).retire).toEqual([]);
});

test('all nine residents request optional emotion in their existing private reply', () => {
  for (const resident of campusResidents) {
    const prompt = buildThuPrivateNpcPrompt(resident.key);
    expect(prompt).toContain('also choose an emotion matching your own response');
    expect(prompt).toContain('Thinking is not a reply emotion');
    expect(prompt).toContain('fits your existing personality');
  }
});
