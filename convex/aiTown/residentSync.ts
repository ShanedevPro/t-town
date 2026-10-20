import type { Game } from './game';
import { Agent } from './agent';
import { Player } from './player';
import { AgentDescription } from './agentDescription';
import { PlayerDescription } from './playerDescription';
import { residentDescriptions } from '../../data/campusResidents';
import { planResidentRoster } from '../campus/residentRoster';

export function syncResidentAgents(game: Game, now: number) {
  const plan = planResidentRoster(
    [...game.world.agents.values()],
    [...game.playerDescriptions.values()],
    new Set([...game.world.players.values()].filter((p) => p.human).map((p) => p.id)),
  );
  for (const id of plan.retire) {
    const agent = [...game.world.agents.values()].find((a) => a.id === id)!;
    game.world.players.get(agent.playerId)?.leave(game, now);
    game.world.agents.delete(agent.id);
    // Descriptions and existing records remain attached to the old IDs.
  }
  for (const npc of residentDescriptions()) {
    let agent = [...game.world.agents.values()].find((a) => a.id === plan.keep[npc.role]);
    if (!agent) {
      const playerId = Player.join(game, now, npc.name, npc.character, npc.description);
      agent = new Agent({ id: game.allocId('agents'), playerId });
      game.world.agents.set(agent.id, agent);
    }
    game.playerDescriptions.set(
      agent.playerId,
      new PlayerDescription({
        playerId: agent.playerId,
        name: npc.name,
        character: npc.character,
        description: npc.description,
        governanceRole: npc.role,
        universityId: 'thu_town',
      }),
    );
    game.agentDescriptions.set(
      agent.id,
      new AgentDescription({ agentId: agent.id, identity: npc.identity, plan: npc.plan }),
    );
  }
  game.descriptionsModified = true;
  return {
    created: plan.create.length,
    retired: plan.retire.length,
    residents: residentDescriptions().length,
  };
}
