export function parseLlmJsonObject(content: string): unknown {
  const trimmed = content.trim();
  const withoutThinking = trimmed.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = withoutThinking.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
  const candidates = [withoutThinking, fenced].filter(
    (candidate): candidate is string => Boolean(candidate),
  );

  const objectStart = withoutThinking.indexOf('{');
  const objectEnd = withoutThinking.lastIndexOf('}');
  if (objectStart >= 0 && objectEnd > objectStart) {
    candidates.push(withoutThinking.slice(objectStart, objectEnd + 1));
  }

  for (const candidate of new Set(candidates)) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // Try the next bounded representation. Callers still validate the schema.
    }
  }
  throw new Error('LLM returned invalid JSON.');
}
