import { readFileSync } from 'fs';

const schemaSource = readFileSync(new URL('./schema.ts', import.meta.url), 'utf8');

describe('entry flow schema contract', () => {
  test('student profiles can be looked up by token identifier only', () => {
    expect(schemaSource).toContain(".index('byTokenIdentifier', ['tokenIdentifier'])");
  });

  test('campus requests are stored separately from playable campus state', () => {
    expect(schemaSource).toContain('campusRequests: defineTable');
    expect(schemaSource).toContain(".index('byTokenIdentifier', ['tokenIdentifier'])");
  });

  test('private NPC chats are stored outside AI Town map conversations', () => {
    expect(schemaSource).toContain('campusNpcChatSessions: defineTable');
    expect(schemaSource).toContain('campusNpcChatMessages: defineTable');
    expect(schemaSource).toContain(".index('studentNpc', ['worldId', 'studentToken', 'npcRole', 'status'])");
    expect(schemaSource).toContain(".index('studentNpcUpdatedAt', ['worldId', 'studentToken', 'npcRole', 'updatedAt'])");
    expect(schemaSource).toContain(".index('session', ['sessionId', 'createdAt'])");
  });
});
