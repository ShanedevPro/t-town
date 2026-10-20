import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './world.ts': () => import('./world'),
};

const publicWorldStatusRef = makeFunctionReference<
  'query',
  { campusId: string },
  {
    worldId: Id<'worlds'>;
    engineId: Id<'engines'>;
    status: 'running' | 'inactive' | 'stoppedByDeveloper';
  } | null
>('world:publicWorldStatusForUniversity');
const publicWorldStateRef = makeFunctionReference<'query', { campusId: string }, any>(
  'world:publicWorldState',
);
const publicGameDescriptionsRef = makeFunctionReference<'query', { campusId: string }, any>(
  'world:publicGameDescriptions',
);

describe('anonymous public live world queries', () => {
  test('returns the THU public world without requiring an identity', async () => {
    const t = convexTest(schema, modules);
    const thu = await seedCampus(t, 'thu_town', 10, true);

    const thuStatus = await t.query(publicWorldStatusRef, { campusId: 'thu_town' });
    const thuState = await t.query(publicWorldStateRef, { campusId: 'thu_town' });

    expect(thuStatus).toEqual({
      worldId: thu.worldId,
      engineId: thu.engineId,
      status: 'running',
    });
    expect(thuState.world.players.map(({ id }: { id: string }) => id)).toEqual([thu.aiPlayerId]);
  });

  test.each(['pku_town', 'default_town'])(
    'rejects non-public campus %s before reading world data',
    async (campusId) => {
    const t = convexTest(schema, modules);
      await expect(t.query(publicWorldStatusRef, { campusId })).rejects.toThrow();
    },
  );

  test('excludes humans, nicknames, tokens, conversations, presence, user content, and agent internals', async () => {
    const t = convexTest(schema, modules);
    const thu = await seedCampus(t, 'thu_town', 30, true);

    const state = await t.query(publicWorldStateRef, { campusId: 'thu_town' });
    const descriptions = await t.query(publicGameDescriptionsRef, { campusId: 'thu_town' });

    expect(state).toEqual({
      world: {
        nextId: 32,
        conversations: [],
        players: [
          {
            id: thu.aiPlayerId,
            lastInput: 999_999,
            position: { x: 30, y: 31 },
            facing: { dx: 0, dy: 1 },
            speed: 1,
          },
        ],
        agents: [
          {
            id: thu.agentId,
            playerId: thu.aiPlayerId,
          },
        ],
        historicalLocations: [],
      },
      engine: { running: true, currentTime: 123_456, lastStepTs: 123_000 },
      currentPlayerId: null,
    });
    expect(descriptions.playerDescriptions).toEqual([
      {
        playerId: thu.aiPlayerId,
        name: 'THU_TOWN Public NPC',
        description: '',
        character: 'npc-avatar',
        governanceRole: 'President',
      },
    ]);
    expect(descriptions.agentDescriptions).toEqual([
      { agentId: thu.agentId, identity: '', plan: '' },
    ]);
    expect(descriptions.worldMap).toEqual(publicMap());

    const serialized = JSON.stringify({ state, descriptions });
    for (const forbidden of [
      thu.humanPlayerId,
      'Private Human Nickname',
      'clerk-private-token',
      'private user content',
      'private agent identity',
      'private agent plan',
      'private-operation-id',
      'human',
      'presence',
      'worldId',
      '_creationTime',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});

type PublicCampusId = 'thu_town' | 'pku_town';

async function seedCampus(
  t: ReturnType<typeof convexTest>,
  campusId: PublicCampusId,
  idBase: number,
  running: boolean,
) {
  const aiPlayerId = `p:${idBase}`;
  const humanPlayerId = `p:${idBase + 1}`;
  const agentId = `a:${idBase}`;
  return await t.run(async (ctx) => {
    const engineId = await ctx.db.insert('engines', {
      running,
      generationNumber: 1,
      currentTime: 123_456,
      lastStepTs: 123_000,
      processedInputNumber: 8,
      nextInputNumber: 9,
    });
    const worldId = await ctx.db.insert('worlds', {
      nextId: idBase + 2,
      conversations: [],
      players: [
        {
          id: aiPlayerId,
          lastInput: 999_999,
          pathfinding: {
            destination: { x: 40, y: 41 },
            started: 999_000,
            state: { kind: 'needsPath' as const },
          },
          activity: { description: 'private runtime activity', until: 1_000_000 },
          position: { x: idBase, y: idBase + 1 },
          facing: { dx: 0, dy: 1 },
          speed: 1,
        },
        {
          id: humanPlayerId,
          human: `clerk-private-token-${campusId}`,
          lastInput: 999_999,
          position: { x: idBase + 2, y: idBase + 3 },
          facing: { dx: 1, dy: 0 },
          speed: 0,
        },
      ],
      agents: [
        {
          id: agentId,
          playerId: aiPlayerId,
          toRemember: `c:${idBase}`,
          lastConversation: 998_000,
          lastInviteAttempt: 998_500,
          inProgressOperation: {
            name: 'private-operation-name',
            operationId: `private-operation-id-${campusId}`,
            started: 999_000,
          },
        },
      ],
      historicalLocations: [],
    });
    await ctx.db.insert('worldStatus', {
      worldId,
      isDefault: true,
      universityId: campusId,
      engineId,
      lastViewed: 999_999,
      status: running ? 'running' : 'inactive',
    });
    await ctx.db.insert('maps', { worldId, ...publicMap() });
    await ctx.db.insert('playerDescriptions', {
      worldId,
      playerId: aiPlayerId,
      name: `${campusId.toUpperCase()} Public NPC`,
      description: 'private NPC prompt content',
      character: 'npc-avatar',
      governanceRole: 'President',
      universityId: campusId,
    });
    await ctx.db.insert('playerDescriptions', {
      worldId,
      playerId: humanPlayerId,
      name: 'Private Human Nickname',
      description: 'private user content',
      character: 'human-avatar',
      universityId: campusId,
    });
    await ctx.db.insert('agentDescriptions', {
      worldId,
      agentId,
      identity: 'private agent identity',
      plan: 'private agent plan',
    });
    return { worldId, engineId, aiPlayerId, humanPlayerId, agentId };
  });
}

function publicMap() {
  return {
    width: 1,
    height: 1,
    tileSetUrl: '/ai-town/assets/public-map.png',
    tileSetDimX: 32,
    tileSetDimY: 32,
    tileDim: 32,
    bgTiles: [[[0]]],
    objectTiles: [[[-1]]],
    animatedSprites: [],
  };
}
