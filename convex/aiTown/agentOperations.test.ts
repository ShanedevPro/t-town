import { jest } from '@jest/globals';
import { runAgentGenerateMessage, runAgentRememberConversation } from './agentOperations';

const generateArgs = {
  worldId: 'world-id' as any,
  playerId: 'p:1',
  agentId: 'a:1',
  conversationId: 'c:1',
  otherPlayerId: 'p:2',
  operationId: 'o:1',
  type: 'continue' as const,
  messageUuid: 'message-1',
};

function createDependencies(reserve: () => Promise<boolean>) {
  return {
    reserve: jest.fn(reserve),
    rememberConversation: jest.fn(async () => undefined),
    startConversationMessage: jest.fn(async () => 'start reply'),
    continueConversationMessage: jest.fn(async () => ({
      text: 'continue reply',
      leaveConversation: false,
    })),
    leaveConversationMessage: jest.fn(async () => 'leave reply'),
  };
}

describe('agent operation autonomous AI budget', () => {
  test('ends a generation safely without calling a provider when budget is exhausted', async () => {
    const dependencies = createDependencies(async () => false);
    const runMutation = jest.fn(async () => undefined);

    await runAgentGenerateMessage({ runMutation } as any, generateArgs, dependencies as any);

    expect(dependencies.reserve).toHaveBeenCalledWith(
      expect.anything(),
      generateArgs.worldId,
      'generateMessage',
    );
    expect(dependencies.startConversationMessage).not.toHaveBeenCalled();
    expect(dependencies.continueConversationMessage).not.toHaveBeenCalled();
    expect(dependencies.leaveConversationMessage).not.toHaveBeenCalled();
    expect(runMutation).toHaveBeenCalledTimes(1);
    expect(runMutation).toHaveBeenCalledWith(expect.anything(), {
      worldId: generateArgs.worldId,
      name: 'agentFinishSendingMessage',
      args: {
        conversationId: generateArgs.conversationId,
        agentId: generateArgs.agentId,
        timestamp: expect.any(Number),
        leaveConversation: true,
        skipMessage: true,
        operationId: generateArgs.operationId,
      },
    });
  });

  test('treats a reservation failure as exhausted instead of retrying provider work', async () => {
    const dependencies = createDependencies(async () => {
      throw new Error('quota unavailable');
    });
    const runMutation = jest.fn(async () => undefined);

    await expect(
      runAgentGenerateMessage({ runMutation } as any, generateArgs, dependencies as any),
    ).resolves.toBeUndefined();
    expect(dependencies.continueConversationMessage).not.toHaveBeenCalled();
    expect(runMutation).toHaveBeenCalledTimes(1);
  });

  test('reserves generation before any provider call and preserves normal completion', async () => {
    const calls: string[] = [];
    const dependencies = createDependencies(async () => {
      calls.push('reserve');
      return true;
    });
    dependencies.continueConversationMessage.mockImplementation(async () => {
      calls.push('provider');
      return { text: 'normal reply', leaveConversation: false };
    });
    const runMutation = jest.fn(async () => undefined);

    await runAgentGenerateMessage({ runMutation } as any, generateArgs, dependencies as any);

    expect(calls).toEqual(['reserve', 'provider']);
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ text: 'normal reply', leaveConversation: false }),
    );
  });

  test('finishes memory work without provider calls when its cascade budget is exhausted', async () => {
    const dependencies = createDependencies(async () => false);
    const runMutation = jest.fn(async () => undefined);
    const args = {
      worldId: 'world-id' as any,
      playerId: 'p:1',
      agentId: 'a:1',
      conversationId: 'c:1',
      operationId: 'o:2',
    };

    await runAgentRememberConversation({ runMutation } as any, args, dependencies as any);

    expect(dependencies.reserve).toHaveBeenCalledWith(
      expect.anything(),
      args.worldId,
      'rememberConversation',
    );
    expect(dependencies.rememberConversation).not.toHaveBeenCalled();
    expect(runMutation).toHaveBeenCalledTimes(1);
    expect(runMutation).toHaveBeenCalledWith(expect.anything(), {
      worldId: args.worldId,
      name: 'finishRememberConversation',
      args: { agentId: args.agentId, operationId: args.operationId },
    });
  });

  test('reserves memory cascade before provider work and preserves normal completion', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const calls: string[] = [];
      const dependencies = createDependencies(async () => {
        calls.push('reserve');
        return true;
      });
      dependencies.rememberConversation.mockImplementation(async () => {
        calls.push('provider');
      });
      const runMutation = jest.fn(async () => undefined);
      const args = {
        worldId: 'world-id' as any,
        playerId: 'p:1',
        agentId: 'a:1',
        conversationId: 'c:1',
        operationId: 'o:2',
      };

      await runAgentRememberConversation({ runMutation } as any, args, dependencies as any);

      expect(calls).toEqual(['reserve', 'provider']);
      expect(runMutation).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ name: 'finishRememberConversation' }),
      );
    } finally {
      jest.restoreAllMocks();
    }
  });
});
