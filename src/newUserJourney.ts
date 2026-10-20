export function getCampusEntryActionLabel({
  isPlaying,
  hasProfile,
  isJoining = false,
}: {
  isPlaying: boolean;
  hasProfile: boolean;
  isJoining?: boolean;
}): 'Leave Campus' | 'Create Student' | 'Enter Campus' | 'Entering...' {
  if (isPlaying) {
    return 'Leave Campus';
  }

  if (!hasProfile) {
    return 'Create Student';
  }

  if (isJoining) {
    return 'Entering...';
  }

  return 'Enter Campus';
}

export function getFirstQuestText(): {
  title: 'First Quest: Talk to a campus leader';
  body: 'Click a campus leader to start a conversation.';
} {
  return {
    title: 'First Quest: Talk to a campus leader',
    body: 'Click a campus leader to start a conversation.',
  };
}
