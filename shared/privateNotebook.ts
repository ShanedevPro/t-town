export const PRIVATE_NOTEBOOK_LIMIT = 1000;
export type LegacyPrivateNotes = { name: string; interest: string; topic: string; shared: string };
export const EMPTY_PRIVATE_NOTES: LegacyPrivateNotes = {
  name: '',
  interest: '',
  topic: '',
  shared: '',
};

export function notebookLength(text: string) {
  return Array.from(text).length;
}

export function notebookEditorText(
  memory: { notebookText?: string; notes: LegacyPrivateNotes } | null | undefined,
  language: 'zh' | 'en',
) {
  if (memory?.notebookText !== undefined) return memory.notebookText;
  const labels =
    language === 'zh'
      ? { name: '怎么称呼你', interest: '你的兴趣', topic: '下次接着聊', shared: '一起聊过的事' }
      : {
          name: 'What to call you',
          interest: 'Your interests',
          topic: 'Pick up next time',
          shared: 'A shared conversation',
        };
  return Object.entries(memory?.notes ?? EMPTY_PRIVATE_NOTES)
    .filter(([, value]) => value.trim())
    .map(([key, value]) => `${labels[key as keyof LegacyPrivateNotes]}：${value}`)
    .join('\n');
}

export function privateNotebookContext(
  memory: { notebookText?: string; notes: LegacyPrivateNotes } | null,
) {
  // An explicitly saved empty notebook intentionally suppresses legacy memory.
  return memory?.notebookText !== undefined
    ? { ...EMPTY_PRIVATE_NOTES, notebookText: memory.notebookText }
    : memory?.notes;
}
