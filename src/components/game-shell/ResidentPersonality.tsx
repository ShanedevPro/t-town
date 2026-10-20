import { findResident } from '../../../data/campusResidents';
import type { GameShellLanguage } from './copy';
import { Pill } from './shared';

export function ResidentPersonality({
  role,
  language,
}: {
  role: string;
  language: GameShellLanguage;
}) {
  const resident = findResident(role);
  if (!resident) return null;
  const copy = resident[language];

  return (
    <div className="grid gap-2 [overflow-wrap:anywhere]" data-testid="resident-personality">
      <div className="flex flex-wrap gap-2">
        <Pill tone="blue">{resident.mbti}</Pill>
        <Pill>{copy.zodiac}</Pill>
      </div>
      <p className="m-0 leading-relaxed text-[#65412a]">{copy.personalityLine}</p>
    </div>
  );
}
