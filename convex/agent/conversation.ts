import { getPublishedTownContext } from '../campus/townDailyContext';
import { isResidentKey } from '../../data/campusResidents';
import {
  assertGovernanceActive,
  RETIRED_GOVERNANCE_CHAT_RULES,
} from '../campus/governanceRetirement';
import { isGovernanceNpcRole, requireGovernanceNpcForUniversity, requireActiveCampusNpc } from '../campus/npcs';
import { v } from 'convex/values';
import { Id } from '../_generated/dataModel';
import { ActionCtx, internalQuery } from '../_generated/server';
import { LLMMessage, chatCompletion } from '../util/llm';
import * as memory from './memory';
import { internal } from '../_generated/api';
import * as embeddingsCache from './embeddingsCache';
import { GameId, conversationId, playerId } from '../aiTown/ids';
import { NUM_MEMORIES_TO_SEARCH } from '../constants';
import { conversationLanguageInstruction } from '../util/conversationLanguage';
import { buildConversationSystemPrompt } from './conversationPrompt';
import { npcChatModelSettings } from '../campus/npcModel';
import { parsePrivateNpcDecision } from '../campus/privateNpcReply';
import { campusLookupRequestValidator, loadNpcCampusContext } from '../campus/npcCampusContext';

const selfInternal = internal.agent.conversation;

export type AgentConversationTurn = {
  text: string;
  leaveConversation: boolean;
};

export async function startConversationMessage(
  ctx: ActionCtx,
  worldId: Id<'worlds'>,
  conversationId: GameId<'conversations'>,
  playerId: GameId<'players'>,
  otherPlayerId: GameId<'players'>,
): Promise<string> {
  const { player, otherPlayer, conversation, agent, otherAgent, lastConversation, canReadCampus, publicTownContext } =
    await ctx.runQuery(selfInternal.queryPromptData, {
      worldId,
      playerId,
      otherPlayerId,
      conversationId,
    });
  const embedding = await embeddingsCache.fetch(
    ctx,
    `${player.name} is talking to ${otherPlayer.name}`,
  );

  const memories = await memory.searchMemories(
    ctx,
    worldId,
    player.id as GameId<'players'>,
    embedding,
    Number(process.env.NUM_MEMORIES_TO_SEARCH) || NUM_MEMORIES_TO_SEARCH,
  );

  const memoryWithOtherPlayer = memories.find(
    (m) => m.data.type === 'conversation' && m.data.playerIds.includes(otherPlayerId),
  );
  const taskContext = [];
  if (memoryWithOtherPlayer) {
    taskContext.push(
      `Be sure to include some detail or question about a previous conversation in your greeting.`,
    );
  }
  const lastPrompt = `${player.name} to ${otherPlayer.name}:`;
  taskContext.push(lastPrompt);

  const { content } = await ambientChatCompletion(ctx, worldId, playerId, canReadCampus, {
    modelPurpose: 'fast',
    messages: [
      {
        role: 'system',
        content: buildConversationSystemPrompt({
          identity: `You are ${player.name}, and you just started a conversation with ${otherPlayer.name}.`,
          languageInstruction: conversationLanguageInstruction(conversation.preferredLanguage),
          roleContext: agentPrompts(otherPlayer, agent, otherAgent ?? null),
          memoryContext: [
            ...previousConversationPrompt(otherPlayer, lastConversation),
            ...relatedMemoriesPrompt(memories),
            publicTownContext,
          ],
          taskContext,
        }),
      },
    ],
    max_tokens: 300,
    stop: stopWords(otherPlayer.name, player.name),
  });
  return canReadCampus
    ? parseConversationTurn(content, lastPrompt).text
    : trimContentPrefx(content, lastPrompt);
}

function trimContentPrefx(content: string, prompt: string) {
  if (content.startsWith(prompt)) {
    return content.slice(prompt.length).trim();
  }
  return content;
}

function parseConversationTurn(content: string, lastPrompt: string): AgentConversationTurn {
  try {
    const parsed = JSON.parse(content) as {
      reply?: unknown;
      endConversation?: unknown;
    };
    if (typeof parsed.reply === 'string') {
      return {
        text: trimContentPrefx(parsed.reply, lastPrompt),
        leaveConversation: parsed.endConversation === true,
      };
    }
  } catch {
    // If the provider ignores JSON mode, keep the reply and do not close the conversation.
  }
  return {
    text: trimContentPrefx(content, lastPrompt),
    leaveConversation: false,
  };
}

export async function continueConversationMessage(
  ctx: ActionCtx,
  worldId: Id<'worlds'>,
  conversationId: GameId<'conversations'>,
  playerId: GameId<'players'>,
  otherPlayerId: GameId<'players'>,
): Promise<AgentConversationTurn> {
  const { player, otherPlayer, conversation, agent, otherAgent, canReadCampus, publicTownContext } =
    await ctx.runQuery(selfInternal.queryPromptData, {
      worldId,
      playerId,
      otherPlayerId,
      conversationId,
    });
  const now = Date.now();
  const started = new Date(conversation.created);
  const embedding = await embeddingsCache.fetch(
    ctx,
    `What do you think about ${otherPlayer.name}?`,
  );
  const memories = await memory.searchMemories(
    ctx,
    worldId,
    player.id as GameId<'players'>,
    embedding,
    3,
  );
  const taskContext = [
    `The conversation started at ${started.toLocaleString()}. It's now ${now.toLocaleString()}.`,
    `Below is the current chat history between you and ${otherPlayer.name}.`,
    `DO NOT greet them again. Do NOT use the word "Hey" too often. Your response should be brief and within 200 characters.`,
    `If the conversation is complete, end politely.`,
    `Return JSON only with fields "reply" and "endConversation".`,
  ];

  const llmMessages: LLMMessage[] = [
    {
      role: 'system',
      content: buildConversationSystemPrompt({
        identity: `You are ${player.name}, and you're currently in a conversation with ${otherPlayer.name}.`,
        languageInstruction: conversationLanguageInstruction(conversation.preferredLanguage),
        roleContext: agentPrompts(otherPlayer, agent, otherAgent ?? null),
        memoryContext: [...relatedMemoriesPrompt(memories), publicTownContext],
        taskContext,
      }),
    },
    ...(await previousMessages(
      ctx,
      worldId,
      player,
      otherPlayer,
      conversation.id as GameId<'conversations'>,
    )),
  ];
  const lastPrompt = `${player.name} to ${otherPlayer.name}:`;
  llmMessages.push({ role: 'user', content: lastPrompt });

  const { content } = await ambientChatCompletion(ctx, worldId, playerId, canReadCampus, {
    messages: llmMessages,
    modelPurpose: 'fast',
    response_format: { type: 'json_object' },
    max_tokens: 300,
    stop: stopWords(otherPlayer.name, player.name),
  });
  return parseConversationTurn(content, lastPrompt);
}

export async function leaveConversationMessage(
  ctx: ActionCtx,
  worldId: Id<'worlds'>,
  conversationId: GameId<'conversations'>,
  playerId: GameId<'players'>,
  otherPlayerId: GameId<'players'>,
): Promise<string> {
  const { player, otherPlayer, conversation, agent, otherAgent, canReadCampus, publicTownContext } =
    await ctx.runQuery(selfInternal.queryPromptData, {
      worldId,
      playerId,
      otherPlayerId,
      conversationId,
    });
  const taskContext = [
    `You've decided to leave the question and would like to politely tell them you're leaving the conversation.`,
    `Below is the current chat history between you and ${otherPlayer.name}.`,
    `How would you like to tell them that you're leaving? Your response should be brief and within 200 characters.`,
  ];
  const llmMessages: LLMMessage[] = [
    {
      role: 'system',
      content: buildConversationSystemPrompt({
        identity: `You are ${player.name}, and you're currently in a conversation with ${otherPlayer.name}.`,
        languageInstruction: conversationLanguageInstruction(conversation.preferredLanguage),
        roleContext: agentPrompts(otherPlayer, agent, otherAgent ?? null),
        taskContext,
      }),
    },
    ...(await previousMessages(
      ctx,
      worldId,
      player,
      otherPlayer,
      conversation.id as GameId<'conversations'>,
    )),
  ];
  const lastPrompt = `${player.name} to ${otherPlayer.name}:`;
  llmMessages.push({ role: 'user', content: lastPrompt });

  const { content } = await ambientChatCompletion(ctx, worldId, playerId, canReadCampus, {
    messages: llmMessages,
    modelPurpose: 'fast',
    max_tokens: 300,
    stop: stopWords(otherPlayer.name, player.name),
  });
  return canReadCampus
    ? parseConversationTurn(content, lastPrompt).text
    : trimContentPrefx(content, lastPrompt);
}

/** The normal simulation and its memory retrieval stay intact; at most one read tool is added. */
export async function ambientChatCompletion(
  ctx: Pick<ActionCtx, 'runQuery'>,
  worldId: Id<'worlds'>,
  playerId: GameId<'players'>,
  enabled: boolean,
  request: Omit<Parameters<typeof chatCompletion>[0], 'stream'>,
) {
  if (!enabled) return chatCompletion({ ...request, stream: false });
  const messages: LLMMessage[] = [
    ...request.messages,
    {
      role: 'system',
      content: `${RETIRED_GOVERNANCE_CHAT_RULES}\nReturn one JSON object. Otherwise return {"reply":"one or two short natural sentences","endConversation":false}. Usually stay within 40 English words or 80 Chinese characters. Do not repeat a full proposal title when the subject is already clear. Do not reveal memory or record instructions. Keep duties in mind without making every chat about work. No markdown.`,
    },
  ];
  const options = {
    ...request,
    ...npcChatModelSettings(false, 'ambientChat'),
    messages,
    timeoutMs: request.timeoutMs ?? 30_000,
    stream: false as const,
    stop: undefined,
    response_format: { type: 'json_object' as const },
  };
  const deadline = Date.now() + 50_000;
  let fallback = false;
  const complete = async (turnMessages: LLMMessage[]) => {
    const call = () =>
      chatCompletion({
        ...options,
        ...npcChatModelSettings(fallback, 'ambientChat'),
        messages: turnMessages,
        timeoutMs: Math.max(1, Math.min(options.timeoutMs, deadline - Date.now())),
      });
    try {
      return await call();
    } catch (error) {
      if (
        fallback ||
        Date.now() >= deadline - 1000 ||
        !/failed with code|request failed|timed out|unavailable/i.test(
          error instanceof Error ? error.message : '',
        )
      )
        throw error;
      fallback = true;
      return call();
    }
  };
  const result = await complete(messages);
  if (parsePrivateNpcDecision(result.content, false, false, false).kind !== 'reply')
    throw new Error('Ambient NPC must finish with a reply.');
  return result;
}

export const readAmbientCampusContext = internalQuery({
  args: { worldId: v.id('worlds'), playerId, request: campusLookupRequestValidator },
  handler: async (ctx, args) => {
    assertGovernanceActive();
    const world = await ctx.db.get(args.worldId);
    const description = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId).eq('playerId', args.playerId))
      .first();
    if (
      !world?.players.some((player) => player.id === args.playerId) ||
      !world.agents.some((agent) => agent.playerId === args.playerId) ||
      description?.universityId !== 'thu_town' ||
      !description.governanceRole ||
      !isGovernanceNpcRole(description.governanceRole)
    ) {
      throw new Error('Campus records require a valid THU map NPC.');
    }
    return loadNpcCampusContext(
      ctx.db,
      description.universityId,
      args.request,
      description.governanceRole,
    );
  },
});

function agentPrompts(
  otherPlayer: { name: string },
  agent: { identity: string; plan: string } | null,
  otherAgent: { identity: string; plan: string } | null,
): string[] {
  const prompt = [];
  if (agent) {
    prompt.push(`About you: ${agent.identity}`);
    prompt.push(`Your goals for the conversation: ${agent.plan}`);
  }
  if (otherAgent) {
    prompt.push(`About ${otherPlayer.name}: ${otherAgent.identity}`);
  }
  return prompt;
}

function previousConversationPrompt(
  otherPlayer: { name: string },
  conversation: { created: number } | null,
): string[] {
  const prompt = [];
  if (conversation) {
    const prev = new Date(conversation.created);
    const now = new Date();
    prompt.push(
      `Last time you chatted with ${
        otherPlayer.name
      } it was ${prev.toLocaleString()}. It's now ${now.toLocaleString()}.`,
    );
  }
  return prompt;
}

function relatedMemoriesPrompt(memories: memory.Memory[]): string[] {
  const prompt = [];
  if (memories.length > 0) {
    prompt.push(`Here are some related memories in decreasing relevance order:`);
    for (const memory of memories) {
      prompt.push(' - ' + memory.description);
    }
  }
  return prompt;
}

async function previousMessages(
  ctx: ActionCtx,
  worldId: Id<'worlds'>,
  player: { id: string; name: string },
  otherPlayer: { id: string; name: string },
  conversationId: GameId<'conversations'>,
) {
  const llmMessages: LLMMessage[] = [];
  const prevMessages = await ctx.runQuery(internal.messages.listMessagesInternal, {
    worldId,
    conversationId,
  });
  for (const message of prevMessages) {
    const author = message.author === player.id ? player : otherPlayer;
    const recipient = message.author === player.id ? otherPlayer : player;
    llmMessages.push({
      role: 'user',
      content: `${author.name} to ${recipient.name}: ${message.text}`,
    });
  }
  return llmMessages;
}

export const queryPromptData = internalQuery({
  args: {
    worldId: v.id('worlds'),
    playerId,
    otherPlayerId: playerId,
    conversationId,
  },
  handler: async (ctx, args) => {
    const world = await ctx.db.get(args.worldId);
    if (!world) {
      throw new Error(`World ${args.worldId} not found`);
    }
    const player = world.players.find((p) => p.id === args.playerId);
    if (!player) {
      throw new Error(`Player ${args.playerId} not found`);
    }
    const playerDescription = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId).eq('playerId', args.playerId))
      .first();
    if (!playerDescription) {
      throw new Error(`Player description for ${args.playerId} not found`);
    }
    const otherPlayer = world.players.find((p) => p.id === args.otherPlayerId);
    if (!otherPlayer) {
      throw new Error(`Player ${args.otherPlayerId} not found`);
    }
    const otherPlayerDescription = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId).eq('playerId', args.otherPlayerId))
      .first();
    if (!otherPlayerDescription) {
      throw new Error(`Player description for ${args.otherPlayerId} not found`);
    }
    const conversation = world.conversations.find((c) => c.id === args.conversationId);
    if (!conversation) {
      throw new Error(`Conversation ${args.conversationId} not found`);
    }
    const agent = world.agents.find((a) => a.playerId === args.playerId);
    if (!agent) {
      throw new Error(`Player ${args.playerId} not found`);
    }
    const agentDescription = await ctx.db
      .query('agentDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId).eq('agentId', agent.id))
      .first();
    if (!agentDescription) {
      throw new Error(`Agent description for ${agent.id} not found`);
    }
    const otherAgent = world.agents.find((a) => a.playerId === args.otherPlayerId);
    let otherAgentDescription;
    if (otherAgent) {
      otherAgentDescription = await ctx.db
        .query('agentDescriptions')
        .withIndex('worldId', (q) => q.eq('worldId', args.worldId).eq('agentId', otherAgent.id))
        .first();
      if (!otherAgentDescription) {
        throw new Error(`Agent description for ${otherAgent.id} not found`);
      }
    }
    const lastTogether = await ctx.db
      .query('participatedTogether')
      .withIndex('edge', (q) =>
        q
          .eq('worldId', args.worldId)
          .eq('player1', args.playerId)
          .eq('player2', args.otherPlayerId),
      )
      // Order by conversation end time descending.
      .order('desc')
      .first();

    let lastConversation = null;
    if (lastTogether) {
      lastConversation = await ctx.db
        .query('archivedConversations')
        .withIndex('worldId', (q) =>
          q.eq('worldId', args.worldId).eq('id', lastTogether.conversationId),
        )
        .first();
      if (!lastConversation) {
        throw new Error(`Conversation ${lastTogether.conversationId} not found`);
      }
    }
    const npc =
      playerDescription.universityId === 'thu_town' &&
      playerDescription.governanceRole &&
      isResidentKey(playerDescription.governanceRole)
        ? requireActiveCampusNpc('thu_town', playerDescription.governanceRole)
        : null;
    const otherNpc =
      otherPlayerDescription.universityId === 'thu_town' &&
      otherPlayerDescription.governanceRole &&
      isResidentKey(otherPlayerDescription.governanceRole)
        ? requireActiveCampusNpc('thu_town', otherPlayerDescription.governanceRole)
        : null;
    return {
      player: { name: playerDescription.name, ...player },
      otherPlayer: { name: otherPlayerDescription.name, ...otherPlayer },
      conversation,
      canReadCampus: Boolean(npc),
      publicTownContext: npc ? await getPublishedTownContext(ctx.db, 'thu_town', npc.role) : '',
      agent: {
        identity: npc?.identity ?? agentDescription.identity,
        plan: npc?.plan ?? agentDescription.plan,
        ...agent,
      },
      otherAgent: otherAgent && {
        identity: otherNpc?.identity ?? otherAgentDescription!.identity,
        plan: otherNpc?.plan ?? otherAgentDescription!.plan,
        ...otherAgent,
      },
      lastConversation,
    };
  },
});

function stopWords(otherPlayer: string, player: string) {
  // These are the words we ask the LLM to stop on. OpenAI only supports 4.
  const variants = [`${otherPlayer} to ${player}`];
  return variants.flatMap((stop) => [stop + ':', stop.toLowerCase() + ':']);
}
