/** Local evaluation: docs/design/llm-settings-20260929. Model choice stays in env. */
export type LlmTask =
  | 'privateChat'
  | 'ambientChat'
  | 'nightChat'
  | 'petDecision'
  | 'petEncounter'
  | 'petChat'
  | 'petReport'
  | 'dailyStory'
  | 'dailyEditor'
  | 'dailyTranslation'
  | 'dailyTitle'
  | 'memorySummary'
  | 'memoryImportance'
  | 'memoryReflection';
export type TaskSampling = {
  enable_thinking: boolean;
  reasoning_effort?: 'low' | 'medium' | 'xhigh';
  temperature?: number;
};
const profiles: Record<LlmTask, TaskSampling> = {
  privateChat: { enable_thinking: true, reasoning_effort: 'low' },
  ambientChat: { enable_thinking: false, temperature: 0.8 },
  nightChat: { enable_thinking: false },
  petDecision: { enable_thinking: false, temperature: 0 },
  petEncounter: { enable_thinking: false, temperature: 0.65 },
  petChat: { enable_thinking: false, temperature: 0.65 },
  petReport: { enable_thinking: false, temperature: 0.65 },
  dailyStory: { enable_thinking: false },
  dailyEditor: { enable_thinking: false, temperature: 0.2 },
  dailyTranslation: { enable_thinking: false, temperature: 0.2 },
  dailyTitle: { enable_thinking: false },
  memorySummary: { enable_thinking: true, reasoning_effort: 'low' },
  memoryImportance: { enable_thinking: false, temperature: 0 },
  memoryReflection: { enable_thinking: false, temperature: 0 },
};
/** Do not send Qwen-specific settings to a future replacement provider/model. */
export function llmTaskSettings(task: LlmTask, model: string): Partial<TaskSampling> {
  const expected = task.startsWith('daily') ? 'qwen3.8-max' : 'qwen3.8-flash';
  if (model !== expected) return {};
  return { ...profiles[task] };
}
export function petTaskFromContext(context: string): LlmTask {
  try {
    const { task } = JSON.parse(context);
    if (task === 'decision') return 'petDecision';
    if (task === 'encounter') return 'petEncounter';
    if (task === 'chat') return 'petChat';
  } catch {
    // Malformed contexts retain the conservative report profile; normal validation owns errors.
  }
  return 'petReport';
}
