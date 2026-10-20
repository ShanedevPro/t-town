import { parseLlmJsonObject } from './llmJson';

describe('LLM JSON object parsing', () => {
  test.each([
    ['{"ok":true}', { ok: true }],
    ['```json\n{"ok":true}\n```', { ok: true }],
    ['<think>private reasoning</think>\n{"ok":true}', { ok: true }],
    ['Here is the result:\n{"ok":true}\nDone.', { ok: true }],
  ])('accepts a bounded JSON object from %s', (content, expected) => {
    expect(parseLlmJsonObject(content)).toEqual(expected);
  });

  test.each(['plain text', '[]', '{broken'])('rejects invalid output %s', (content) => {
    expect(() => parseLlmJsonObject(content)).toThrow('LLM returned invalid JSON.');
  });
});
