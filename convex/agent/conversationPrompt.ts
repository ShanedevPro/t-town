export function buildConversationSystemPrompt(parts: {
  identity: string;
  languageInstruction: string;
  roleContext: string[];
  memoryContext?: string[];
  taskContext: string[];
}) {
  const seen = new Set<string>();
  return [
    parts.identity,
    parts.languageInstruction,
    ...parts.roleContext,
    ...(parts.memoryContext ?? []),
    ...parts.taskContext,
  ]
    .filter((line) => line.trim().length > 0)
    .filter((line) => {
      const normalized = line.trim();
      if (seen.has(normalized)) {
        return false;
      }
      seen.add(normalized);
      return true;
    })
    .join('\n');
}
