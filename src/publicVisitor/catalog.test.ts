import { publicVisitorCatalogs } from './catalog';

describe('public Visitor read-only catalog', () => {
  test.each(['thu_town', 'pku_town'] as const)(
    '%s exposes exactly nine public NPC profiles and clearly labeled examples',
    (campusId) => {
      const catalog = publicVisitorCatalogs[campusId];

      expect(catalog.npcs).toHaveLength(9);
      expect(new Set(catalog.npcs.map((npc) => npc.id)).size).toBe(9);
      expect(
        new Set(catalog.npcs.map((npc) => `${npc.position.x},${npc.position.y}`)).size,
      ).toBe(9);
      expect(catalog.example.isExample).toBe(true);
      expect(catalog.example.disclaimer).toContain('虚构示例');
      expect(catalog.dataNotice).toContain('持续运行的小镇');
      expect(catalog.dataNotice).toContain('不显示真人');
      expect(catalog.dataNotice).not.toContain('静态演示');
    },
  );
});
