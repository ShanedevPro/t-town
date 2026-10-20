import { readFileSync } from 'node:fs';

function readSource(name: string) {
  return readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
}

describe('game panel structural polish', () => {
  test('keeps bulletin next-step actions available without the UI V2 visual flag', () => {
    const source = readSource('BulletinPanel.tsx');
    expect(source).toContain('No announcements yet');
    expect(source).toContain('暂无公告');
    expect(source).not.toContain('listCampusNews');
  });
});
