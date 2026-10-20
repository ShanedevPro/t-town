import type { FeedbackKind } from '../../../shared/gameFeedback';
import type { Id } from '../../../convex/_generated/dataModel';
export type FeedbackDraft = {
  kind: FeedbackKind;
  description: string;
  requestId: string;
  file?: File;
  uploadId?: Id<'gameFeedbackUploads'>;
  sent?: boolean;
  attempted?: boolean;
};
const drafts = new Map<string, FeedbackDraft>();
export function getFeedbackDraft(owner: string): FeedbackDraft {
  const saved = drafts.get(owner);
  if (saved) return saved;
  const draft: FeedbackDraft = { kind: 'bug', description: '', requestId: crypto.randomUUID() };
  if (drafts.size >= 20) {
    const oldest = [...drafts.keys()][0];
    if (oldest) drafts.delete(oldest);
  }
  drafts.set(owner, draft);
  return draft;
}
export function clearFeedbackDraft(owner: string) {
  drafts.delete(owner);
}
export function feedbackError(error: unknown, english: boolean) {
  const code =
    typeof error === 'object' && error !== null && 'data' in error ? String(error.data) : '';
  if (code === 'rate_limited')
    return english
      ? 'You have reached today’s feedback limit. Please try tomorrow.'
      : '今天的反馈次数已用完，请明天再试。';
  if (code === 'invalid_image')
    return english
      ? 'Choose a static PNG, JPEG or WebP image under 2 MB.'
      : '请选择 2 MB 以内的静态 PNG、JPEG 或 WebP 图片。';
  if (code === 'invalid_description')
    return english ? 'Please write 5–2,000 characters.' : '请填写 5–2,000 个字。';
  return english
    ? 'Could not confirm submission. Your draft is kept; please retry.'
    : '暂时无法确认提交结果。内容已保留，请重试。';
}

export function editFeedbackDraft(
  draft: FeedbackDraft,
  edit: Partial<Pick<FeedbackDraft, 'kind' | 'description' | 'file'>>,
) {
  if (draft.attempted || Object.prototype.hasOwnProperty.call(edit, 'file')) {
    draft.requestId = crypto.randomUUID();
    draft.uploadId = undefined;
    draft.attempted = false;
  }
  Object.assign(draft, edit);
}
export function clearFeedbackAccountDrafts(accountKey: string) {
  for (const key of drafts.keys()) if (key.endsWith(`:${accountKey}`)) drafts.delete(key);
}
