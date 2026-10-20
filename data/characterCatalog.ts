import { findResident } from './campusResidents';
// Pure catalog metadata shared by the browser and Convex validators.
export const npcAppearanceByRole: Record<string, string> = {
  President: 'npc-president',
  'Policy & Council Coordinator': 'npc-coordinator',
  'Discipline Strategy Officer': 'npc-discipline',
  'Talent Cultivation Officer': 'npc-talent',
  'Research & Academic Quality Officer': 'npc-research',
  'Student Development & Campus Life Officer': 'npc-campus-life',
  'Faculty & Staff Representative': 'npc-faculty',
  'Finance & Operations Officer': 'npc-finance',
  'External Cooperation Officer': 'npc-external',
};

export const npcPresets = [
  ['npc-president', 'president', 'Plum president', '紫衣校长'],
  ['npc-coordinator', 'coordinator', 'Charcoal coordinator', '炭灰协调官'],
  ['npc-discipline', 'discipline', 'Ink-blue strategist', '墨蓝规划官'],
  ['npc-talent', 'talent', 'Cream mentor', '暖色导师'],
  ['npc-research', 'research', 'Teal scholar', '青绿学者'],
  ['npc-campus-life', 'sage-cardigan', 'Sage cardigan', '鼠尾草开衫'],
  ['npc-faculty', 'faculty', 'Brown representative', '棕衣教职工代表'],
  ['npc-finance', 'finance', 'Burgundy officer', '酒红事务官'],
  ['npc-external', 'navy-blazer', 'Navy blazer', '海军蓝外套'],
] as const;

export const studentPresets = [
  ['student-yellow-hoodie', 'yellow-hoodie', 'Yellow hoodie', '明黄卫衣'],
  ['student-mint-sweatshirt', 'mint-sweatshirt', 'Mint sweatshirt', '薄荷绿卫衣'],
  ['student-coral-cardigan', 'coral-cardigan', 'Coral cardigan', '珊瑚红开衫'],
  ['student-blue-varsity', 'blue-varsity', 'Blue varsity jacket', '蓝色棒球服'],
  ['student-lavender-sweater', 'lavender-sweater', 'Lavender sweater', '薰衣草毛衣'],
  ['student-cream-knitwear', 'cream-knitwear', 'Cream knitwear', '奶油色针织衫'],
  ['student-denim-jacket', 'denim-jacket', 'Denim jacket', '牛仔外套'],
  ['student-forest-overshirt', 'forest-overshirt', 'Forest overshirt', '森林绿衬衫'],
  ['student-peach-hoodie', 'peach-hoodie', 'Peach hoodie', '蜜桃色卫衣'],
  ['student-red-track', 'red-track', 'Red track jacket', '红色运动外套'],
  ['student-sky-blue-shirt', 'sky-blue-shirt', 'Sky-blue shirt', '天蓝衬衫'],
  ['student-plum-overalls', 'plum-overalls', 'Plum overalls', '梅紫背带裤'],
] as const;

export const defaultStudentAppearance = studentPresets[0][0];
export const studentPresetIds: readonly string[] = studentPresets.map(([id]) => id);
// Saved profiles and world inputs may still contain these IDs. Keep aliases,
// rather than the retired artwork, so they render with the current collection.
export const legacyStudentAppearanceAliases: Record<string, string> = {
  f1: 'student-yellow-hoodie',
  f2: 'student-mint-sweatshirt',
  f3: 'student-coral-cardigan',
  f4: 'student-blue-varsity',
  f5: 'student-lavender-sweater',
  f6: 'student-cream-knitwear',
  f7: 'student-denim-jacket',
  f8: 'student-forest-overshirt',
};
export const legacyStudentAppearanceIds = Object.keys(legacyStudentAppearanceAliases);
export const acceptedStudentAppearanceIds = [...studentPresetIds, ...legacyStudentAppearanceIds];

export function isStudentAppearance(id: string | null | undefined): id is string {
  return typeof id === 'string' && studentPresetIds.includes(id);
}

export function resolveCharacterKey(character: string, governanceRole?: string) {
  return (
    findResident(governanceRole)?.character ||
    (governanceRole && npcAppearanceByRole[governanceRole]) ||
    legacyStudentAppearanceAliases[character] ||
    character
  );
}

export function characterLabel(id: string, language = 'en') {
  const preset = [...npcPresets, ...studentPresets].find(
    ([key]) => key === resolveCharacterKey(id),
  );
  return preset ? preset[language.startsWith('zh') ? 3 : 2] : id.toUpperCase();
}
