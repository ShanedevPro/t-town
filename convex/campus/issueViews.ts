type CampusIssueRecord = {
  authorTokenIdentifier?: string;
  authorPlayerId?: string;
  sourceConversationId?: string;
  sourceSessionId?: unknown;
  sourceDraftId?: unknown;
  publishRequestId?: string;
  hiddenAt?: number;
  hiddenBy?: string;
  hiddenReason?: string;
  restoredAt?: number;
  restoredBy?: string;
};

export function toCampusIssueView<T extends CampusIssueRecord>(
  issue: T,
  currentActorToken?: string,
) {
  const {
    authorTokenIdentifier,
    authorPlayerId: _authorPlayerId,
    sourceConversationId: _sourceConversationId,
    sourceSessionId: _sourceSessionId,
    sourceDraftId: _sourceDraftId,
    publishRequestId: _publishRequestId,
    hiddenAt: _hiddenAt,
    hiddenBy: _hiddenBy,
    hiddenReason: _hiddenReason,
    restoredAt: _restoredAt,
    restoredBy: _restoredBy,
    ...publicIssue
  } = issue;

  return {
    ...publicIssue,
    isMine: currentActorToken !== undefined && authorTokenIdentifier === currentActorToken,
  };
}
