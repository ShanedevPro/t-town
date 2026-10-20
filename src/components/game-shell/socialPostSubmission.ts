export function splitSocialPostSubmission<T extends { isEditing: boolean }>(submission: T) {
  const { isEditing, ...mutationDraft } = submission;
  return { isEditing, mutationDraft };
}
