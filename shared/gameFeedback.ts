export type FeedbackKind = 'bug' | 'suggestion';
export type FeedbackStatus = 'pending' | 'in_progress' | 'resolved' | 'closed';
export type FeedbackDiagnostics = {
  release: string;
  screen: string;
  locale: 'zh' | 'en';
  device: 'mobile' | 'desktop';
  quest?: string;
};
export const FEEDBACK_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export function validFeedbackRequestId(value: string) {
  return /^[a-zA-Z0-9_-]{8,100}$/.test(value);
}
export function feedbackDescription(value: string) {
  const text = value.trim();
  if (text.length < 5 || text.length > 2000) throw new Error('invalid_description');
  return text;
}
