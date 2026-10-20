import type { GoldieStepId } from '../../../shared/goldie';

const recoveryTargets: Partial<Record<GoldieStepId, string>> = {
  square: 'social-board',
  requests: 'social-board',
  socialDraft: 'social-compose',
};

/** Returning from an editor must point back to a real control, not an absent input. */
export function resolveGoldieTarget(
  step: GoldieStepId,
  expected: string,
  available: ReadonlySet<string>,
) {
  if (step === 'proposalDraft' && available.has('npc-existing-draft'))
    return { id: 'npc-existing-draft', recovering: false };
  const recovery = recoveryTargets[step];
  if (expected && !available.has(expected) && recovery && available.has(recovery))
    return { id: recovery, recovering: true };
  return { id: expected, recovering: false };
}

export function goldieTargetCopy(step: GoldieStepId, target: string, english: boolean) {
  const copy: Record<string, [string, string]> = {
    'npc-existing-draft': [
      '草稿已经整理好了。点「看看草稿」，检查和修改你的提案，保存后再决定是否公开。',
      'Your draft is ready. Open Review draft to check and edit it, then save before deciding whether to publish.',
    ],
    'social-board': [
      '先回到「广场」，我们接着认识同学的卡片。',
      'Return to Square to explore the student cards together.',
    ],
    'social-compose': [
      '先点卡片制作入口，回到你的介绍。可以先存草稿，准备好了再公开。',
      'Open your card editor to continue. Save a private draft and share when you are ready.',
    ],
    'social-title': [
      '写一个标题，再简单介绍你想做什么。我们先把想法写下来。',
      'Write a title and a short introduction about what you would like to do.',
    ],
    'social-preview': [
      '点「公开预览」，看看同学会看到的样子。现在还没有发布。',
      'Open Card preview to see how your introduction will look. It is not published yet.',
    ],
    'social-save-draft': [
      '确认预览后，点「保存本地草稿」。草稿只留在这台设备，公开发布由你决定。',
      'Save your local draft after checking the preview. It stays on this device until you publish.',
    ],
  };
  if (target === 'social-board' || target === 'npc-existing-draft' || step === 'socialDraft')
    return copy[target]?.[english ? 1 : 0];
  return undefined;
}

export function goldieAnchorLeft(targetCenter: number, coachWidth: number, availableWidth: number) {
  return Math.max(16, Math.min(targetCenter - coachWidth * 0.7, availableWidth - coachWidth - 16));
}
