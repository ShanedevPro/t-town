import { World } from './world';
import { PlayerDescription } from './playerDescription';
import { AgentDescription } from './agentDescription';
import { syncResidentAgents } from './residentSync';
import { getGovernanceNpcDescriptionsForUniversity } from '../campus/npcs';
import { campusResidents } from '../../data/campusResidents';
import { agentInputs } from './agentInputs';

function fixture() {
  const old = getGovernanceNpcDescriptionsForUniversity('thu_town');
  const world = new World({
    nextId: 100,
    conversations: [
      {
        id: 'c:10',
        creator: 'p:0',
        created: 1,
        numMessages: 2,
        participants: [
          { playerId: 'p:0', invited: 1, status: { kind: 'participating', started: 1 } },
          { playerId: 'p:90', invited: 1, status: { kind: 'participating', started: 1 } },
        ],
      },
    ],
    players: [
      ...old.map((_, i) => ({
        id: `p:${i}`,
        position: { x: i + 1, y: 1 },
        facing: { dx: 1, dy: 0 },
        speed: 0,
        lastInput: 0,
      })),
      {
        id: 'p:90',
        human: 'user:keep',
        position: { x: 15, y: 15 },
        facing: { dx: 1, dy: 0 },
        speed: 0,
        lastInput: 0,
      },
    ],
    agents: old.map((_, i) => ({ id: `a:${i}`, playerId: `p:${i}` })),
  });
  return {
    world,
    allocId: (kind: 'players' | 'agents') => `${kind === 'players' ? 'p' : 'a'}:${world.nextId++}`,
    worldMap: { width: 32, height: 32, objectTiles: [] },
    playerDescriptions: new Map(
      old.map((npc, i) => [
        `p:${i}`,
        new PlayerDescription({
          playerId: `p:${i}`,
          name: npc.name,
          description: npc.description,
          character: npc.character,
          governanceRole: npc.role,
          universityId: 'thu_town',
        }),
      ]),
    ),
    agentDescriptions: new Map(
      old.map((npc, i) => [
        `a:${i}`,
        new AgentDescription({ agentId: `a:${i}`, identity: npc.identity, plan: npc.plan }),
      ]),
    ),
    descriptionsModified: false,
  } as any;
}

test('replaces the cast with fresh IDs, preserves historical descriptions/humans and converges twice', () => {
  const game = fixture();
  const old = game.playerDescriptions.get('p:0');
  expect(syncResidentAgents(game, 100)).toEqual({ created: 9, retired: 9, residents: 9 });
  const ids = [...game.world.agents.keys()];
  expect(ids).toHaveLength(9);
  expect(ids.every((id: any) => Number(id.slice(2)) >= 100)).toBe(true);
  expect(game.world.players.has('p:90')).toBe(true);
  expect(game.playerDescriptions.get('p:0')).toBe(old);
  expect(game.world.players.has('p:0')).toBe(false);
  expect(game.world.conversations.size).toBe(0);
  expect(syncResidentAgents(game, 101)).toEqual({ created: 0, retired: 0, residents: 9 });
  expect([...game.world.agents.keys()]).toEqual(ids);
  expect(
    [...game.world.agents.values()].map(
      (a: any) => game.playerDescriptions.get(a.playerId).governanceRole,
    ),
  ).toEqual(campusResidents.map((r) => r.key));
  // An already queued old bootstrap input cannot bring the leaders back.
  agentInputs.createAgent.handler(game, 102, { descriptionIndex: 0, universityId: 'thu_town' });
  agentInputs.syncGovernanceAgents.handler(game, 103, {
    targetAgentCount: 9,
    universityId: 'thu_town',
  });
  expect([...game.world.agents.keys()]).toEqual(ids);
  expect(
    agentInputs.finishDoSomething.handler(game, 104, { agentId: 'a:0' as any, operationId: 'old' }),
  ).toBeNull();
});

test('adds only four guests to an existing five-resident town and preserves resident IDs', () => {
  const game = fixture();
  syncResidentAgents(game, 100);
  const guestRoles = new Set(campusResidents.slice(5).map((r) => r.key));
  const originalIds = new Map<string, { agentId: string; playerId: string }>();
  for (const agent of [...game.world.agents.values()] as any[]) {
    const description = game.playerDescriptions.get(agent.playerId);
    if (guestRoles.has(description.governanceRole)) {
      game.world.players.delete(agent.playerId);
      game.world.agents.delete(agent.id);
      game.playerDescriptions.delete(agent.playerId);
      game.agentDescriptions.delete(agent.id);
    } else {
      originalIds.set(description.governanceRole, { agentId: agent.id, playerId: agent.playerId });
      description.character = 'npc-campus-life';
    }
  }
  expect(syncResidentAgents(game, 101)).toEqual({ created: 4, retired: 0, residents: 9 });
  for (const resident of campusResidents.slice(0, 5)) {
    const saved = originalIds.get(resident.key)!;
    expect(game.world.agents.get(saved.agentId).playerId).toBe(saved.playerId);
    expect(game.playerDescriptions.get(saved.playerId).character).toBe(resident.character);
  }
  expect(syncResidentAgents(game, 102)).toEqual({ created: 0, retired: 0, residents: 9 });
});
