import { useEffect, useRef, useState } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from './campusIdentity';
import { PlayerPortrait } from './CharacterPortrait';
import { ChatExpressionPicker } from './ChatExtras';
import { PixelButton } from './shared';

type ReplyTarget = { _id: Id<'campusIssueComments'>; authorNickname: string };
type StoredComment = { text: string; requestId: string; replyTo?: ReplyTarget };
function readDraft(key: string): StoredComment {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<StoredComment> | null;
    if (
      value &&
      typeof value.text === 'string' &&
      value.text.length <= 1200 &&
      typeof value.requestId === 'string'
    )
      return {
        text: value.text,
        requestId: value.requestId,
        ...(value.replyTo &&
        typeof value.replyTo._id === 'string' &&
        typeof value.replyTo.authorNickname === 'string'
          ? { replyTo: { _id: value.replyTo._id, authorNickname: value.replyTo.authorNickname } }
          : {}),
      };
  } catch {
    /* storage is optional */
  }
  return { text: '', requestId: crypto.randomUUID() };
}

export function IssueDiscussion({
  issueId,
  profileId,
  language,
  identity,
  commentCount,
}: {
  issueId: Id<'campusIssues'>;
  profileId: string;
  language: 'en' | 'zh';
  identity: CampusIdentityArgs;
  commentCount: number;
}) {
  const zh = language === 'zh';
  const storageKey = `ttown:issue-comment:v1:${profileId}:${issueId}`;
  const [draft, setDraft] = useState(() => readDraft(storageKey));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const sending = useRef(false);
  const { results, status, loadMore } = usePaginatedQuery(
    api.campusDiscussion.listComments,
    { issueId, ...identity },
    { initialNumItems: 25 },
  );
  const add = useMutation(api.campusDiscussion.addComment);
  const remove = useMutation(api.campusDiscussion.deleteComment);
  const report = useMutation(api.campusDiscussion.reportComment);
  const markRead = useMutation(api.campusDiscussion.markRepliesRead);
  const unread = useQuery(api.campusDiscussion.unreadReplies, identity);
  const hasUnread = unread?.includes(issueId) ?? false;
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft));
    } catch {
      /* optional draft persistence */
    }
  }, [draft, storageKey]);
  useEffect(() => {
    if (hasUnread && results.length)
      void markRead({
        issueId,
        commentIds: results.slice(-200).map((comment) => comment._id),
        ...identity,
      }).catch(() => undefined);
  }, [hasUnread, issueId, results, markRead, identity]);

  function edit(text: string) {
    setDraft((current) => ({ ...current, text, requestId: crypto.randomUUID() }));
    setError('');
  }
  async function send() {
    if (sending.current || composing.current || !draft.text.trim()) return;
    sending.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await add({
        issueId,
        text: draft.text,
        requestId: draft.requestId,
        replyToCommentId: draft.replyTo?._id,
        ...identity,
      });
      setDraft({ text: '', requestId: crypto.randomUUID() });
      setMessage(zh ? '评论已发送。' : 'Comment posted.');
      input.current?.focus();
    } catch (failure) {
      const detail = String(failure);
      setError(
        /Daily comment limit/.test(detail)
          ? zh
            ? '今天的评论次数已用完，草稿已保留。'
            : 'Daily comment limit reached. Your draft is saved.'
          : /wait a moment/.test(detail)
            ? zh
              ? '发得有点快，请稍等一下。草稿已保留。'
              : 'Please wait a moment. Your draft is saved.'
            : zh
              ? '暂时没发出去，草稿已保留，请重试。'
              : 'Could not post. Your draft is saved; please retry.',
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  async function removeComment(commentId: Id<'campusIssueComments'>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await remove({ commentId, ...identity });
      setMessage(zh ? '评论已删除。' : 'Comment deleted.');
    } catch {
      setError(zh ? '暂时无法删除，请重试。' : 'Could not delete. Please retry.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="ttown-discussion"
      aria-labelledby={`discussion-${issueId}`}
      data-testid="issue-discussion"
    >
      <h3 id={`discussion-${issueId}`}>
        {zh ? '讨论' : 'Discussion'} <span>{commentCount}</span>
      </h3>
      {status === 'LoadingFirstPage' && (
        <p role="status">{zh ? '正在加载讨论…' : 'Loading discussion…'}</p>
      )}
      {status !== 'LoadingFirstPage' && results.length === 0 && (
        <p className="ttown-issue-muted">
          {zh
            ? '还没有评论。说说你的经历，或补充一个办法。'
            : 'No comments yet. Share your experience or suggest a way forward.'}
        </p>
      )}
      <ol className="ttown-discussion-list">
        {results.map((comment) => (
          <li
            key={comment._id}
            className={`ttown-comment ${comment.rootCommentId ? 'ttown-comment-reply' : ''}`}
            data-testid="issue-comment"
          >
            <PlayerPortrait
              name={comment.authorNickname}
              characterKey={comment.avatar}
              portraitId={comment.portraitId}
              variant="compact"
              decorative
            />
            <div className="ttown-comment-body">
              <div className="ttown-comment-meta">
                <b>{comment.authorNickname}</b>
                <time dateTime={new Date(comment.createdAt).toISOString()}>
                  {new Date(comment.createdAt).toLocaleString(zh ? 'zh-CN' : 'en-GB', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </div>
              {comment.replyToNickname && (
                <span className="ttown-issue-muted">
                  {zh ? '回复 ' : 'Replying to '}
                  {comment.replyToNickname}
                </span>
              )}
              <p>
                {comment.visibility === 'visible'
                  ? comment.text
                  : comment.visibility === 'deleted'
                    ? zh
                      ? '这条评论已删除。'
                      : 'This comment was deleted.'
                    : zh
                      ? '这条评论已隐藏。'
                      : 'This comment was hidden.'}
              </p>
              {comment.visibility === 'visible' && (
                <div className="ttown-comment-actions">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setDraft((current) => ({
                        ...current,
                        replyTo: { _id: comment._id, authorNickname: comment.authorNickname },
                        requestId: crypto.randomUUID(),
                      }));
                      input.current?.focus();
                    }}
                  >
                    {zh ? '回复' : 'Reply'}
                  </button>
                  {comment.isMine ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeComment(comment._id)}
                    >
                      {zh ? '删除' : 'Delete'}
                    </button>
                  ) : (
                    <details>
                      <summary>{zh ? '举报' : 'Report'}</summary>
                      <div
                        className="ttown-comment-report"
                        role="group"
                        aria-label={zh ? '举报原因' : 'Report reason'}
                      >
                        {(['harassment', 'spam', 'privacy', 'other'] as const).map(
                          (reason, index) => (
                            <button
                              key={reason}
                              type="button"
                              disabled={busy}
                              onClick={(event) => {
                                const run = async () => {
                                  const details = event.currentTarget.closest('details');
                                  setBusy(true);
                                  setError('');
                                  try {
                                    await report({ commentId: comment._id, reason, ...identity });
                                    setMessage(zh ? '已提交举报。' : 'Report submitted.');
                                    if (details) details.open = false;
                                  } catch {
                                    setError(
                                      zh
                                        ? '暂时无法举报，请稍后重试。'
                                        : 'Could not report. Please try again later.',
                                    );
                                  } finally {
                                    setBusy(false);
                                  }
                                };
                                void run();
                              }}
                            >
                              {
                                (zh
                                  ? ['人身攻击', '垃圾信息', '泄露隐私', '其他问题']
                                  : ['Harassment', 'Spam', 'Privacy', 'Other'])[index]
                              }
                            </button>
                          ),
                        )}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {status === 'CanLoadMore' && (
        <button type="button" className="ttown-chat-link" onClick={() => loadMore(25)}>
          {zh ? '加载更多评论' : 'Load more comments'}
        </button>
      )}
      {status === 'LoadingMore' && <p role="status">{zh ? '正在加载…' : 'Loading…'}</p>}
      <form
        className="ttown-comment-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {draft.replyTo && (
          <div className="ttown-comment-target">
            {zh ? '回复 ' : 'Replying to '}
            {draft.replyTo.authorNickname}
            <button
              type="button"
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  replyTo: undefined,
                  requestId: crypto.randomUUID(),
                }))
              }
            >
              {zh ? '取消回复' : 'Cancel reply'}
            </button>
          </div>
        )}
        <label className="sr-only" htmlFor={`comment-input-${issueId}`}>
          {zh ? '说说你的看法' : 'Share your thoughts'}
        </label>
        <textarea
          ref={input}
          id={`comment-input-${issueId}`}
          data-testid="issue-comment-input"
          value={draft.text}
          maxLength={600}
          rows={2}
          disabled={busy}
          placeholder={zh ? '说说你的看法…' : 'Share your thoughts…'}
          onChange={(event) => edit(event.target.value)}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !composing.current &&
              !event.nativeEvent.isComposing &&
              event.keyCode !== 229
            ) {
              event.preventDefault();
              void send();
            }
          }}
        />
        <div className="ttown-comment-compose-actions">
          <ChatExpressionPicker
            language={language}
            disabled={busy}
            onEmoji={(emoji) => {
              if (composing.current) return;
              const start = input.current?.selectionStart ?? draft.text.length;
              const end = input.current?.selectionEnd ?? start;
              const next = draft.text.slice(0, start) + emoji + draft.text.slice(end);
              if (next.length > 600) return;
              edit(next);
              requestAnimationFrame(() => {
                input.current?.focus();
                input.current?.setSelectionRange(start + emoji.length, start + emoji.length);
              });
            }}
          />
          <span className="ttown-issue-muted">{draft.text.length}/600</span>
          <PixelButton
            type="submit"
            tone="blue"
            disabled={busy || !draft.text.trim()}
            loading={busy}
            testId="issue-comment-send"
          >
            {zh ? '发送' : 'Send'}
          </PixelButton>
        </div>
      </form>
      {error && (
        <p role="alert" className="ttown-issue-error">
          {error}
        </p>
      )}
      <p role="status" className="ttown-issue-feedback">
        {message}
      </p>
    </section>
  );
}

export function IssueCommentModeration({
  identity,
  language,
}: {
  identity: CampusIdentityArgs;
  language: 'en' | 'zh';
}) {
  const reports = useQuery(api.campusDiscussion.listReports, identity);
  const resolve = useMutation(api.campusDiscussion.resolveReport);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const zh = language === 'zh';
  return (
    <section className="grid gap-3" data-testid="issue-comment-moderation">
      <h3>{zh ? '议题评论举报' : 'Reported issue comments'}</h3>
      {reports === undefined ? (
        <p role="status">{zh ? '正在加载…' : 'Loading…'}</p>
      ) : reports.length === 0 ? (
        <p>{zh ? '暂无待处理的举报。' : 'No reports awaiting review.'}</p>
      ) : (
        reports.map((report) => (
          <article key={report._id} className="border p-3 grid gap-2">
            <b>
              {report.issueTitle} · {report.authorNickname}
            </b>
            <p className="whitespace-pre-wrap break-words">
              {report.text || (zh ? '原评论已删除' : 'Original comment deleted')}
            </p>
            <p>
              {
                (
                  {
                    harassment: zh ? '人身攻击' : 'Harassment',
                    spam: zh ? '垃圾信息' : 'Spam',
                    privacy: zh ? '泄露隐私' : 'Privacy',
                    other: zh ? '其他问题' : 'Other',
                  } as Record<string, string>
                )[report.reason]
              }
            </p>
            <div className="flex gap-2">
              {[true, false].map((hide) => (
                <PixelButton
                  key={String(hide)}
                  tone={hide ? 'red' : 'paper'}
                  disabled={Boolean(busy)}
                  onClick={() => {
                    const run = async () => {
                      setBusy(report._id);
                      setError('');
                      try {
                        await resolve({ reportId: report._id, hide, ...identity });
                      } catch {
                        setError(
                          zh ? '处理失败，请重试。' : 'Could not resolve report. Please retry.',
                        );
                      } finally {
                        setBusy('');
                      }
                    };
                    void run();
                  }}
                >
                  {hide
                    ? zh
                      ? '隐藏评论'
                      : 'Hide comment'
                    : zh
                      ? '保留并结案'
                      : 'Keep and resolve'}
                </PixelButton>
              ))}
            </div>
          </article>
        ))
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
