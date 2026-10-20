import {
  MAX_PRIVATE_NPC_REPLY_BYTES,
  MAX_PRIVATE_NPC_REPLY_CHARACTERS,
  parsePrivateNpcChatTurn,
  validatePrivateNpcReply,
  validateGeneratedNpcReplyShape,
} from './privateNpcReply';

describe('private NPC reply parsing', () => {
  test('accepts the documented JSON response', () => {
    expect(
      parsePrivateNpcChatTurn('{"reply":"Welcome to campus.","endConversation":false}'),
    ).toEqual({
      text: 'Welcome to campus.',
      endConversation: false,
    });
  });

  test.each(['neutral', 'happy', 'shy', 'proud', 'attentive', 'annoyed'])(
    'preserves valid reply emotion %s',
    (emotion) => {
      expect(parsePrivateNpcChatTurn(JSON.stringify({ reply: 'Hi', emotion }))).toEqual({
        text: 'Hi',
        endConversation: false,
        emotion,
      });
    },
  );
  test.each([undefined, null, 1, {}, 'thinking', 'angry', 'Happy'])(
    'ignores invalid optional emotion %s without breaking chat',
    (emotion) => {
      expect(parsePrivateNpcChatTurn(JSON.stringify({ reply: 'Hi', emotion }))).toEqual({
        text: 'Hi',
        endConversation: false,
      });
    },
  );

  test('accepts a fenced JSON reply from a compatible provider', () => {
    expect(
      parsePrivateNpcChatTurn('```json\n{"reply":"现在可以交流。","endConversation":false}\n```'),
    ).toEqual({ text: '现在可以交流。', endConversation: false });
  });

  test.each([
    ['plain text', 'NPC returned invalid JSON.'],
    ['{"reply":42}', 'NPC returned an invalid reply.'],
    ['{"reply":"   "}', 'NPC returned an invalid reply.'],
    ['{}', 'NPC returned an invalid reply.'],
  ])('rejects malformed model output %s', (content, message) => {
    expect(() => parsePrivateNpcChatTurn(content)).toThrow(message);
  });

  test('enforces both character and UTF-8 byte limits', () => {
    expect(
      validatePrivateNpcReply(`  ${'a'.repeat(MAX_PRIVATE_NPC_REPLY_CHARACTERS)}  `),
    ).toHaveLength(MAX_PRIVATE_NPC_REPLY_CHARACTERS);
    expect(() => validatePrivateNpcReply('a'.repeat(MAX_PRIVATE_NPC_REPLY_CHARACTERS + 1))).toThrow(
      'NPC returned an oversized reply.',
    );

    const multibyteReply = '😀'.repeat(Math.floor(MAX_PRIVATE_NPC_REPLY_BYTES / 4) + 1);
    expect(Array.from(multibyteReply).length).toBeLessThanOrEqual(MAX_PRIVATE_NPC_REPLY_CHARACTERS);
    expect(() => validatePrivateNpcReply(multibyteReply)).toThrow(
      'NPC returned an oversized reply.',
    );
  });
});

test('repairs structurally truncated live provider replies without rejecting valid short answers', () => {
  expect(() =>
    validateGeneratedNpcReplyShape(
      JSON.stringify({
        reply: 'Honestly? I am still in the ',
        'finding a real need': 'phase. I am still testing.',
        endConversation: false,
      }),
    ),
  ).toThrow('invalid reply shape');
  expect(() =>
    validateGeneratedNpcReplyShape(JSON.stringify({ reply: '这是系统瓶颈，不是' })),
  ).toThrow('invalid reply shape');
  expect(() =>
    validateGeneratedNpcReplyShape(JSON.stringify({ reply: 'No.', endConversation: false })),
  ).not.toThrow();
  expect(() =>
    validateGeneratedNpcReplyShape(JSON.stringify({ searchQuery: '清华最新新闻' })),
  ).not.toThrow();
  expect(parsePrivateNpcChatTurn(JSON.stringify({ reply: 'Legacy reply' })).text).toBe(
    'Legacy reply',
  );
});

test.each([
  '[ {"reply":"unfinished","endConversation":false} ]',
  'prefix {"reply":"Hi","endConversation":false}',
])('rejects wrapped live output without changing legacy parsing: %s', (content) => {
  expect(() => validateGeneratedNpcReplyShape(content)).toThrow();
  expect(parsePrivateNpcChatTurn(content).text).toBeTruthy();
});
