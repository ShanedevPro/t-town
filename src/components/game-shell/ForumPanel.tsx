import { useGoldie } from '../goldie/GoldieContext';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useTranslation } from 'react-i18next';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from './campusIdentity';
import { PixelButton } from './shared';
import { usePageVisible } from './usePageVisible';
import { SocialPortrait } from './SocialPortrait';
import { useSchoolRegistry } from '../entry/SchoolRegistryContext';
import { registrationUniversityForIdentity } from '../../../shared/registrationUniversities';
import { INVITED_GUEST_AFFILIATION_ID, invitedGuestLabel } from '../../../shared/schoolRegistry';
import './ForumPanel.css';

type Language = 'zh' | 'en';
const strings = {
  zh: {
    title: '校园论坛',
    new: '发帖',
    all: '最新',
    mine: '我的帖子',
    notices: '回复我的',
    back: '返回论坛',
    postTitle: '标题',
    body: '正文',
    publish: '发布',
    save: '保存',
    cancel: '取消',
    reply: '回复',
    send: '发送回复',
    edit: '编辑',
    delete: '删除',
    report: '举报',
    more: '加载更多',
    loading: '加载中…',
    empty: '还没有帖子，来聊点什么吧。',
    noNotices: '还没有收到回复。',
    noReplies: '还没有回复。',
    edited: '已编辑',
    deleted: '内容已删除或隐藏',
    unavailable: '帖子已删除或不可见。',
    confirm: '确认删除？',
    reported: '举报已提交',
    reason: '举报原因',
    privacy: '隐私泄露',
    spam: '垃圾信息',
    harassment: '骚扰',
    other: '其他',
    unread: '未读',
    moderation: '论坛举报',
    dismiss: '忽略举报',
    hide: '隐藏内容',
    noReports: '暂无待处理举报',
    former: '已注销用户',
  },
  en: {
    title: 'Campus Forum',
    new: 'New post',
    all: 'Latest',
    mine: 'My posts',
    notices: 'Replies to me',
    back: 'Back to forum',
    postTitle: 'Title',
    body: 'Body',
    publish: 'Publish',
    save: 'Save',
    cancel: 'Cancel',
    reply: 'Reply',
    send: 'Send reply',
    edit: 'Edit',
    delete: 'Delete',
    report: 'Report',
    more: 'Load more',
    loading: 'Loading…',
    empty: 'No posts yet. Start a conversation.',
    noNotices: 'No replies to you yet.',
    noReplies: 'No replies yet.',
    edited: 'Edited',
    deleted: 'Content deleted or hidden',
    unavailable: 'This post is no longer available.',
    confirm: 'Delete this content?',
    reported: 'Report submitted',
    reason: 'Report reason',
    privacy: 'Privacy',
    spam: 'Spam',
    harassment: 'Harassment',
    other: 'Other',
    unread: 'Unread',
    moderation: 'Forum reports',
    dismiss: 'Dismiss',
    hide: 'Hide content',
    noReports: 'No pending reports',
    former: 'Former student',
  },
};
function errorText(error: unknown, lang: Language) {
  const code =
    error instanceof ConvexError && typeof error.data === 'object' && error.data
      ? (error.data as { code?: string }).code
      : '';
  const messages: Record<string, [string, string]> = {
    FORUM_LENGTH: [
      '请检查内容是否为空或超出字数限制。',
      'Check the required fields and character limits.',
    ],
    FORUM_COOLDOWN: [
      '操作太快，请稍等几秒再试。',
      'Please wait a few seconds before trying again.',
    ],
    FORUM_DAILY_LIMIT: [
      '今天的操作次数已达上限，请稍后再试。',
      'You have reached the daily limit. Please try later.',
    ],
    FORUM_UNAVAILABLE: [
      '内容已删除或不可操作，请返回论坛。',
      'This content is unavailable. Return to the forum.',
    ],
    FORUM_ACCESS: [
      '请先完成校园认证和个人档案。',
      'Campus access and a completed profile are required.',
    ],
    FORUM_REQUEST: ['请刷新后重试。', 'Please refresh and try again.'],
  };
  return (
    messages[code ?? '']?.[lang === 'zh' ? 0 : 1] ??
    (lang === 'zh' ? '操作失败，请稍后再试。' : 'Something went wrong. Please try again.')
  );
}
function useOperation(lang: Language) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const running = useRef(false);
  async function run(work: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(errorText(e, lang));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run };
}
function Feedback({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="forum-error">
      {error}
    </p>
  ) : null;
}
function More({ status, load, lang }: { status: string; load: () => void; lang: Language }) {
  return status === 'CanLoadMore' ? (
    <PixelButton onClick={load}>{strings[lang].more}</PixelButton>
  ) : status === 'LoadingFirstPage' || status === 'LoadingMore' ? (
    <p role="status">{strings[lang].loading}</p>
  ) : null;
}
function Author({
  portraitPresetId,portraitUrl,
  schoolId,
  name,
  avatar,
  time,
  edited,
  lang,
}: {
  portraitPresetId?:string;portraitUrl?:string;
  schoolId?: string;
  name: string;
  avatar: string;
  time: number;
  edited?: boolean;
  lang: Language;
}) {
  const registry = useSchoolRegistry();
  const registeredSchool = registry?.schools.find((school) => school.schoolId === schoolId);
  const fallbackSchool = registrationUniversityForIdentity(schoolId);
  const schoolName = schoolId === INVITED_GUEST_AFFILIATION_ID ? invitedGuestLabel(lang)
    : lang === 'zh' ? registeredSchool?.nameZh ?? fallbackSchool?.zh : registeredSchool?.nameEn ?? fallbackSchool?.en;
  return (
    <div className="forum-author">
      <SocialPortrait portraitPresetId={portraitPresetId} portraitUrl={portraitUrl} characterKey={avatar} name={name} />
      <div className="forum-author-info">
        <div className="forum-author-heading">
          <strong>{name === 'Former student' ? strings[lang].former : name}</strong>
          {schoolName && name !== 'Former student' && <span className="forum-school">{schoolName}</span>}
        </div>
        <div className="forum-meta">
          <time dateTime={new Date(time).toISOString()}>
            {new Date(time).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en', {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </time>
          {edited ? ` · ${strings[lang].edited}` : ''}
        </div>
      </div>
    </div>
  );
}
const draftKey = (account: string, suffix: string) => `ttown:forum:v1:${account}:${suffix}`;
function useDraft(key: string) {
  const [draft, setDraft] = useState(() => {
    try {
      const d: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (
        d &&
        typeof d === 'object' &&
        'title' in d &&
        'text' in d &&
        'requestId' in d &&
        typeof d.title === 'string' &&
        typeof d.text === 'string' &&
        typeof d.requestId === 'string'
      )
        return d as { title: string; text: string; requestId: string };
    } catch {}
    return { title: '', text: '', requestId: crypto.randomUUID() };
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(draft));
    } catch {}
  }, [draft, key]);
  const change = (field: 'title' | 'text', value: string) =>
    setDraft((d) => ({ ...d, [field]: value, requestId: crypto.randomUUID() }));
  const clear = () => {
    setDraft({ title: '', text: '', requestId: crypto.randomUUID() });
    try {
      localStorage.removeItem(key);
    } catch {}
  };
  return { draft, change, clear };
}
// Mark only replies actually brought into view, including full replies in the inbox.
function useReadVisible(identity: CampusIdentityArgs, revision: unknown, active: boolean) {
  const container = useRef<HTMLDivElement>(null);
  const marked = useRef(new Set<string>());
  const enabled = useRef(active);
  enabled.current = active;
  const mark = useMutation(api.campusForum.markRead);
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (stopped || !enabled.current || document.visibilityState !== 'visible') return;
        const ids = entries
          .filter((e) => e.isIntersecting && e.intersectionRatio >= 0.3)
          .map((e) => (e.target as HTMLElement).dataset.replyId as Id<'forumReplies'>)
          .filter((id) => id && !marked.current.has(id));
        for (let i = 0; i < ids.length; i += 40) {
          const batch = ids.slice(i, i + 40);
          batch.forEach((id) => marked.current.add(id));
          void mark({ ...identity, replyIds: batch }).catch(() => {
            batch.forEach((id) => marked.current.delete(id));
          });
        }
      },
      { threshold: 0.3 },
    );
    container.current?.querySelectorAll('[data-reply-id]').forEach((el) => observer.observe(el));
    return () => {
      stopped = true;
      observer.disconnect();
    };
  }, [revision, identity, mark, active]);
  return container;
}
function protectComposition(event: KeyboardEvent) {
  if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) {
    event.preventDefault();
  }
}
export function ForumContent({
  accountKey,
  identity,
  active,
}: {
  accountKey: string;
  identity: CampusIdentityArgs;
  active: boolean;
}) {
  const { i18n } = useTranslation();
  const lang: Language = i18n.resolvedLanguage?.startsWith('zh') ? 'zh' : 'en';
  const c = strings[lang];
  type ListMode = 'latest' | 'mine' | 'notices';
  const [mode, setMode] = useState<ListMode>('latest');
  const [visited, setVisited] = useState(new Set<ListMode>(['latest']));
  const [composing, setComposing] = useState(false);
  const [postId, setPostId] = useState<Id<'forumPosts'> | null>(null);
  const unread = useQuery(api.campusForum.unreadCount, identity) ?? 0;
  const pageVisible = usePageVisible();
  const reading = active && pageVisible;
  const container = useRef<HTMLElement>(null);
  const positions = useRef<Record<ListMode, number>>({ latest: 0, mine: 0, notices: 0 });
  const listing = !postId && !composing;
  useLayoutEffect(() => {
    if (container.current)
      container.current.scrollTop = postId || composing ? 0 : positions.current[mode];
  }, [mode, postId, composing]);
  const home = () => {
    setPostId(null);
    setComposing(false);
  };
  return (
    <section
      className="forum-panel forum-content"
      ref={container}
      data-testid="signal-forum-content"
      onScroll={() => {
        if (listing && container.current) positions.current[mode] = container.current.scrollTop;
      }}
    >
      {listing && (
        <div className="forum-toolbar">
          <nav className="forum-view-controls" aria-label={c.title}>
            {(['latest', 'mine', 'notices'] as const).map((tab) => (
              <button
                type="button"
                key={tab}
                aria-pressed={mode === tab}
                data-testid={`forum-view-${tab}`}
                onClick={() => {
                  setVisited((old) => new Set(old).add(tab));
                  setMode(tab);
                }}
              >
                {tab === 'latest' ? c.all : tab === 'mine' ? c.mine : c.notices}
                {tab === 'notices' && unread > 0 ? ` (${unread > 99 ? '99+' : unread})` : ''}
              </button>
            ))}
          </nav>
          <button
            type="button"
            className="signal-button signal-button--primary"
            data-testid="forum-new"
            onClick={() => setComposing(true)}
          >
            {c.new}
          </button>
        </div>
      )}
      {(['latest', 'mine', 'notices'] as const).map((tab) => (
        <div key={tab} hidden={!listing || mode !== tab} className="forum-list-view">
          {visited.has(tab) &&
            (tab === 'notices' ? (
              <Notices
                identity={identity}
                lang={lang}
                open={setPostId}
                active={reading && listing && mode === tab}
              />
            ) : (
              <PostList identity={identity} mine={tab === 'mine'} lang={lang} open={setPostId} />
            ))}
        </div>
      ))}
      {composing && !postId && (
        <div className="forum-compose">
          <button type="button" className="signal-text-button" onClick={home}>
            {c.back}
          </button>
          <h2>{c.new}</h2>
          <NewPost
            accountKey={accountKey}
            identity={identity}
            lang={lang}
            done={(id) => {
              setPostId(id);
              setComposing(false);
            }}
            cancel={home}
          />
        </div>
      )}
      {postId && (
        <ForumThread
          key={postId}
          postId={postId}
          accountKey={accountKey}
          identity={identity}
          lang={lang}
          back={home}
          active={reading}
        />
      )}
    </section>
  );
}

function PostList({
  identity,
  mine,
  lang,
  open,
}: {
  identity: CampusIdentityArgs;
  mine: boolean;
  lang: Language;
  open: (id: Id<'forumPosts'>) => void;
}) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.campusForum.listPosts,
    { ...identity, mine },
    { initialNumItems: 20 },
  );
  const recordRead = useGoldie()?.quests?.read;
  useEffect(() => {
    if (status !== 'LoadingFirstPage') recordRead?.('forum_read');
  }, [status, recordRead]);
  const c = strings[lang];
  return (
    <div className="forum-list">
      {!results.length && status === 'Exhausted' && <p>{c.empty}</p>}
      {results.map((post) => (
        <article className="forum-card" key={post._id}>
          <Author name={post.nickname} avatar={post.avatar} schoolId={post.homeUniversityId ?? post.universityId} portraitPresetId={post.portraitPresetId} portraitUrl={post.portraitUrl} time={post.displayAt ?? post.createdAt} lang={lang} />
          <button className="forum-post-link" onClick={() => open(post._id)}>
            <h3>{post.title}</h3>
            <p>{post.text}</p>
            <span className="forum-meta">
              {post.replyCount} {c.reply}
            </span>
          </button>
        </article>
      ))}
      <More status={status} load={() => loadMore(20)} lang={lang} />
    </div>
  );
}
function Fields({
  title,
  text,
  onTitle,
  onText,
  lang,
  max = 2000,
}: {
  title?: string;
  text: string;
  onTitle?: (v: string) => void;
  onText: (v: string) => void;
  lang: Language;
  max?: number;
}) {
  const c = strings[lang];
  return (
    <>
      {onTitle && (
        <label>
          {c.postTitle}
          <input
            autoFocus
            value={title}
            maxLength={160}
            onKeyDown={protectComposition}
            onChange={(e) => onTitle(e.target.value)}
            required
            data-testid="forum-title"
          />
          <small>{Array.from(title ?? '').length}/80</small>
        </label>
      )}
      <label>
        {onTitle ? c.body : c.reply}
        <textarea
          value={text}
          rows={onTitle ? 6 : 3}
          maxLength={max * 2}
          onKeyDown={protectComposition}
          onChange={(e) => onText(e.target.value)}
          required
          data-testid="forum-body"
        />
        <small>
          {Array.from(text).length}/{max}
        </small>
      </label>
    </>
  );
}
function NewPost({
  accountKey,
  identity,
  lang,
  done,
  cancel,
}: {
  accountKey: string;
  identity: CampusIdentityArgs;
  lang: Language;
  done: (id: Id<'forumPosts'>) => void;
  cancel: () => void;
}) {
  const { draft, change, clear } = useDraft(draftKey(accountKey, 'post')),
    op = useOperation(lang),
    create = useMutation(api.campusForum.createPost),
    c = strings[lang];
  return (
    <form
      className="forum-form"
      onSubmit={(e) => {
        e.preventDefault();
        void op.run(async () => {
          const id = await create({ ...identity, ...draft });
          clear();
          done(id);
        });
      }}
    >
      <Fields
        title={draft.title}
        text={draft.text}
        onTitle={(v) => change('title', v)}
        onText={(v) => change('text', v)}
        lang={lang}
      />
      <Feedback error={op.error} />
      <div className="forum-actions">
        <PixelButton type="submit" tone="green" disabled={op.busy} testId="forum-publish">
          {c.publish}
        </PixelButton>
        <PixelButton onClick={cancel} disabled={op.busy}>
          {c.cancel}
        </PixelButton>
      </div>
    </form>
  );
}
function ForumThread({
  postId,
  accountKey,
  identity,
  lang,
  back,
  active,
}: {
  postId: Id<'forumPosts'>;
  accountKey: string;
  identity: CampusIdentityArgs;
  lang: Language;
  back: () => void;
  active: boolean;
}) {
  const post = useQuery(api.campusForum.getPost, { ...identity, postId }),
    { results, status, loadMore } = usePaginatedQuery(
      api.campusForum.listReplies,
      { ...identity, postId },
      { initialNumItems: 25 },
    );
  const send = useMutation(api.campusForum.addReply),
    op = useOperation(lang),
    { draft, change, clear } = useDraft(draftKey(accountKey, postId)),
    c = strings[lang];
  const [replyTo, setReplyTo] = useState<{ id: Id<'forumReplies'>; name: string } | null>(null);
  const compose = useRef<HTMLDivElement>(null);
  const readContainer = useReadVisible(identity, results, active);
  return (
    <div className="forum-thread" ref={readContainer}>
      <PixelButton onClick={back}>{c.back}</PixelButton>
      {post === undefined ? (
        <p>{c.loading}</p>
      ) : post === null ? (
        <p role="status">{c.unavailable}</p>
      ) : (
        <>
          <article className="forum-card forum-main">
            <Author
              name={post.nickname}
              schoolId={post.homeUniversityId ?? post.universityId}
              avatar={post.avatar} portraitPresetId={post.portraitPresetId} portraitUrl={post.portraitUrl}
              time={post.displayAt ?? post.createdAt}
              edited={post.edited}
              lang={lang}
            />
            <h2>{post.title}</h2>
            <p className="forum-text">{post.text}</p>
            <ContentActions
              postId={postId}
              title={post.title}
              text={post.text}
              mine={post.isMine}
              identity={identity}
              lang={lang}
            />
          </article>
          <h3>
            {post.replyCount} {c.reply}
          </h3>
          {!results.length && status === 'Exhausted' && <p>{c.noReplies}</p>}
          {results.map((reply) => (
            <article
              className="forum-card"
              key={reply._id}
              data-testid="forum-reply"
              data-reply-id={reply._id}
            >
              <Author
                name={reply.nickname}
                schoolId={reply.homeUniversityId ?? reply.universityId}
                avatar={reply.avatar} portraitPresetId={reply.portraitPresetId} portraitUrl={reply.portraitUrl}
                time={reply.displayAt ?? reply.createdAt}
                edited={reply.edited}
                lang={lang}
              />
              {reply.replyToNickname && (
                <p className="forum-meta">
                  ↳ {reply.replyToNickname === 'Former student' ? c.former : reply.replyToNickname}
                </p>
              )}
              <p className="forum-text">
                {reply.visibility === 'visible' ? reply.text : c.deleted}
              </p>
              {reply.visibility === 'visible' && (
                <div className="forum-actions">
                  <PixelButton
                    onClick={() => {
                      setReplyTo({ id: reply._id, name: reply.nickname });
                      compose.current?.scrollIntoView({ block: 'nearest' });
                      compose.current?.querySelector('textarea')?.focus();
                    }}
                  >
                    {c.reply}
                  </PixelButton>
                  <ContentActions
                    postId={postId}
                    replyId={reply._id}
                    text={reply.text}
                    mine={reply.isMine}
                    identity={identity}
                    lang={lang}
                  />
                </div>
              )}
            </article>
          ))}
          <More status={status} load={() => loadMore(25)} lang={lang} />
          <div ref={compose}>
            <form
              className="forum-form"
              onSubmit={(e) => {
                e.preventDefault();
                void op.run(async () => {
                  await send({
                    ...identity,
                    postId,
                    text: draft.text,
                    requestId: draft.requestId,
                    replyToId: replyTo?.id,
                  });
                  clear();
                  setReplyTo(null);
                });
              }}
            >
              {replyTo && (
                <div className="forum-actions">
                  ↳ {replyTo.name}
                  <PixelButton onClick={() => setReplyTo(null)}>{c.cancel}</PixelButton>
                </div>
              )}
              <Fields text={draft.text} onText={(v) => change('text', v)} lang={lang} max={600} />
              <Feedback error={op.error} />
              <PixelButton type="submit" tone="green" disabled={op.busy} testId="forum-send">
                {c.send}
              </PixelButton>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
function ContentActions({
  postId,
  replyId,
  title,
  text,
  mine,
  identity,
  lang,
}: {
  postId: Id<'forumPosts'>;
  replyId?: Id<'forumReplies'>;
  title?: string;
  text: string;
  mine: boolean;
  identity: CampusIdentityArgs;
  lang: Language;
}) {
  const edit = useMutation(api.campusForum.editContent),
    remove = useMutation(api.campusForum.deleteContent),
    report = useMutation(api.campusForum.reportContent),
    op = useOperation(lang),
    c = strings[lang];
  const [mode, setMode] = useState<'none' | 'edit' | 'delete' | 'report'>('none'),
    [body, setBody] = useState(text),
    [heading, setHeading] = useState(title ?? ''),
    [reason, setReason] = useState<'spam' | 'privacy' | 'harassment' | 'other'>('spam'),
    [reported, setReported] = useState(false);
  const args = { ...identity, postId, replyId };
  return (
    <div className="forum-content-actions">
      <div className="forum-actions">
        {mine ? (
          <>
            <PixelButton
              onClick={() => {
                setBody(text);
                setHeading(title ?? '');
                setMode('edit');
              }}
            >
              {c.edit}
            </PixelButton>
            <PixelButton tone="red" onClick={() => setMode('delete')}>
              {c.delete}
            </PixelButton>
          </>
        ) : (
          <PixelButton disabled={reported} onClick={() => setMode('report')}>
            {reported ? c.reported : c.report}
          </PixelButton>
        )}
      </div>
      {mode === 'edit' && (
        <form
          className="forum-form"
          onSubmit={(e) => {
            e.preventDefault();
            void op.run(async () => {
              await edit({ ...args, title: replyId ? undefined : heading, text: body });
              setMode('none');
            });
          }}
        >
          <Fields
            title={heading}
            text={body}
            onTitle={replyId ? undefined : setHeading}
            onText={setBody}
            lang={lang}
            max={replyId ? 600 : 2000}
          />
          <div className="forum-actions">
            <PixelButton type="submit" disabled={op.busy}>
              {c.save}
            </PixelButton>
            <PixelButton onClick={() => setMode('none')}>{c.cancel}</PixelButton>
          </div>
        </form>
      )}
      {mode === 'delete' && (
        <div className="forum-confirm">
          <p>{c.confirm}</p>
          <PixelButton
            tone="red"
            disabled={op.busy}
            onClick={() =>
              void op.run(async () => {
                await remove(args);
                setMode('none');
              })
            }
          >
            {c.delete}
          </PixelButton>
          <PixelButton onClick={() => setMode('none')}>{c.cancel}</PixelButton>
        </div>
      )}
      {mode === 'report' && (
        <div className="forum-form">
          <label>
            {c.reason}
            <select value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
              {(['spam', 'privacy', 'harassment', 'other'] as const).map((r) => (
                <option key={r} value={r}>
                  {c[r]}
                </option>
              ))}
            </select>
          </label>
          <div className="forum-actions">
            <PixelButton
              disabled={op.busy}
              onClick={() =>
                void op.run(async () => {
                  await report({ ...args, reason });
                  setReported(true);
                  setMode('none');
                })
              }
            >
              {c.report}
            </PixelButton>
            <PixelButton onClick={() => setMode('none')}>{c.cancel}</PixelButton>
          </div>
        </div>
      )}
      <Feedback error={op.error} />
    </div>
  );
}
function Notices({
  identity,
  lang,
  open,
  active,
}: {
  active: boolean;
  identity: CampusIdentityArgs;
  lang: Language;
  open: (id: Id<'forumPosts'>) => void;
}) {
  const { results, status, loadMore } = usePaginatedQuery(api.campusForum.listNotices, identity, {
      initialNumItems: 20,
    }),
    c = strings[lang];
  const readContainer = useReadVisible(identity, results, active);
  return (
    <div className="forum-list" ref={readContainer}>
      {!results.length && status === 'Exhausted' && <p>{c.noNotices}</p>}
      {results.map((n) => (
        <article className="forum-card" key={n._id} data-reply-id={n.replyId}>
          <Author name={n.nickname} avatar={n.avatar} schoolId={n.homeUniversityId ?? n.universityId} portraitPresetId={n.portraitPresetId} portraitUrl={n.portraitUrl} time={n.createdAt} lang={lang} />
          <button className="forum-post-link" onClick={() => open(n.postId)}>
            <h3>
              {n.title} {!n.read && <span className="forum-unread">{c.unread}</span>}
            </h3>
            <p>{n.text}</p>
          </button>
        </article>
      ))}
      <More status={status} load={() => loadMore(20)} lang={lang} />
    </div>
  );
}
export function ForumModeration({
  identity,
  language,
}: {
  identity: CampusIdentityArgs;
  language: Language;
}) {
  const { results, status, loadMore } = usePaginatedQuery(api.campusForum.listReports, identity, {
      initialNumItems: 20,
    }),
    resolve = useMutation(api.campusForum.resolveReport),
    op = useOperation(language),
    c = strings[language];
  return (
    <section className="forum-panel">
      <h3>{c.moderation}</h3>
      <Feedback error={op.error} />
      {!results.length && status === 'Exhausted' && <p>{c.noReports}</p>}
      {results.map((r) => (
        <article className="forum-card" key={r._id}>
          <strong>
            {r.title} · {r.nickname}
          </strong>
          <p>{c[r.reason]}</p>
          <p className="forum-text">{r.text}</p>
          <div className="forum-actions">
            <PixelButton
              disabled={op.busy}
              onClick={() =>
                void op.run(() => resolve({ ...identity, reportId: r._id, hide: false }))
              }
            >
              {c.dismiss}
            </PixelButton>
            <PixelButton
              tone="red"
              disabled={op.busy}
              onClick={() =>
                void op.run(() => resolve({ ...identity, reportId: r._id, hide: true }))
              }
            >
              {c.hide}
            </PixelButton>
          </div>
        </article>
      ))}
      <More status={status} load={() => loadMore(20)} lang={language} />
    </section>
  );
}
