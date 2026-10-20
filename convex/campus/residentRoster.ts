import { campusResidents, isResidentKey } from '../../data/campusResidents';
import { getGovernanceNpcDescriptionsForUniversity } from './npcs';

type Description = {
  playerId: string;
  governanceRole?: string;
  universityId?: string;
  name: string;
};
/** Only verified legacy identities and duplicate residents are retired; unrelated actors survive. */
export function planResidentRoster(
  agents: readonly { id: string; playerId: string }[],
  descriptions: readonly Description[],
  humans: ReadonlySet<string> = new Set(),
) {
  const legacy = getGovernanceNpcDescriptionsForUniversity('thu_town');
  const byId = new Map(descriptions.map((d) => [d.playerId, d]));
  const kept = new Map<string, string>();
  const retire: string[] = [];
  for (const agent of agents) {
    const d = byId.get(agent.playerId);
    if (!d || humans.has(agent.playerId) || (d.universityId && d.universityId !== 'thu_town'))
      continue;
    if (d.governanceRole && isResidentKey(d.governanceRole)) {
      if (kept.has(d.governanceRole)) retire.push(agent.id);
      else kept.set(d.governanceRole, agent.id);
    } else if (
      legacy.some(
        (npc) => npc.role === d.governanceRole || (!d.governanceRole && npc.name === d.name),
      )
    ) {
      retire.push(agent.id);
    }
  }
  return {
    retire,
    keep: Object.fromEntries(kept),
    create: campusResidents.filter((r) => !kept.has(r.key)).map((r) => r.key),
  };
}
