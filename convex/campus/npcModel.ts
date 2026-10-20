import { llmTaskSettings } from '../util/llmTaskSettings';
/** Separate private and ambient settings; preserve legacy settings for other models. */
export function npcChatModelSettings(
  fallback = false,
  task: 'privateChat' | 'ambientChat' = 'privateChat',
) {
  const model = fallback
    ? (process.env.LLM_NPC_FALLBACK_MODEL ?? 'qwen3.7-max')
    : (process.env.LLM_NPC_MODEL ?? 'qwen3.8-max');
  if (model === 'qwen3.8-flash') return { model, ...llmTaskSettings(task, model) };
  return {
    model,
    enable_thinking: false,
    temperature: 0.8,
  };
}
