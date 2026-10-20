import { useAction, useMutation, usePaginatedQuery } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../convex/_generated/api';
import type { FunctionReturnType } from 'convex/server';
import type { FeedbackKind, FeedbackStatus } from '../../shared/gameFeedback';
import type { CampusIdentityArgs } from '../components/game-shell/campusIdentity';
type Report = FunctionReturnType<typeof api.gameFeedback.list>['page'][number];
const statuses = ['pending', 'in_progress', 'resolved', 'closed'] as const;
const labels = {
  zh: { pending: '待处理', in_progress: '处理中', resolved: '已解决', closed: '已关闭' },
  en: { pending: 'Pending', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' },
};
export function GameFeedbackPage({ identity }: { identity: CampusIdentityArgs }) {
  const { i18n } = useTranslation(),
    en = i18n.resolvedLanguage?.startsWith('en') ?? false;
  const c = (zh: string, english: string) => (en ? english : zh);
  const [status, setStatus] = useState<FeedbackStatus | 'all'>('pending'),
    [kind, setKind] = useState<FeedbackKind | 'all'>('all');
  const result = usePaginatedQuery(
    api.gameFeedback.list,
    { ...identity, ...(status === 'all' ? {} : { status }), ...(kind === 'all' ? {} : { kind }) },
    { initialNumItems: 20 },
  );
  return (
    <section className="grid gap-4" data-testid="admin-game-feedback">
      <p>
        {c(
          '玩家反馈仅团队可见。处理状态不会影响任务奖励。',
          'Feedback is private to the team. Review status does not affect quest rewards.',
        )}
      </p>
      <div className="flex flex-wrap gap-4">
        <label className="grid gap-1">
          {c('处理状态', 'Status')}
          <select
            className="min-h-[44px] border p-2"
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            <option value="all">{c('全部', 'All')}</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {labels[en ? 'en' : 'zh'][s]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          {c('反馈类型', 'Type')}
          <select
            className="min-h-[44px] border p-2"
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
          >
            <option value="all">{c('全部', 'All')}</option>
            <option value="bug">{c('遇到 Bug', 'Bug')}</option>
            <option value="suggestion">{c('提个建议', 'Suggestion')}</option>
          </select>
        </label>
      </div>
      {result.status === 'LoadingFirstPage' ? (
        <p role="status">{c('正在加载反馈……', 'Loading feedback…')}</p>
      ) : !result.results.length ? (
        <p>{c('暂无符合条件的反馈。', 'No feedback matches these filters.')}</p>
      ) : (
        result.results.map((row) => (
          <FeedbackReport key={row._id} row={row} identity={identity} en={en} />
        ))
      )}
      {result.status === 'CanLoadMore' && (
        <button className="min-h-[44px] border p-2" onClick={() => result.loadMore(20)}>
          {c('加载更多', 'Load more')}
        </button>
      )}
      {result.status === 'LoadingMore' && <p role="status">{c('正在加载……', 'Loading…')}</p>}
    </section>
  );
}
function FeedbackReport({
  row,
  identity,
  en,
}: {
  row: Report;
  identity: CampusIdentityArgs;
  en: boolean;
}) {
  const c = (zh: string, english: string) => (en ? english : zh);
  const [note, setNote] = useState(row.adminNote ?? ''),
    [status, setStatus] = useState(row.status),
    [revision, setRevision] = useState(row.revision);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [image, setImage] = useState(''),
    [imageBusy, setImageBusy] = useState(false),
    [imageError, setImageError] = useState(false),
    [saved, setSaved] = useState(false);
  const mounted = useRef(true),
    imageLock = useRef(false),
    saveLock = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const review = useMutation(api.gameFeedback.review),
    read = useAction(api.gameFeedbackArtwork.read);
  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image);
    },
    [image],
  );
  async function loadImage() {
    if (imageLock.current) return;
    imageLock.current = true;
    setImageBusy(true);
    setImageError(false);
    try {
      const bytes = await read({ ...identity, reportId: row._id });
      if (mounted.current) setImage(URL.createObjectURL(new Blob([bytes], { type: 'image/png' })));
    } catch {
      if (mounted.current) setImageError(true);
    } finally {
      imageLock.current = false;
      if (mounted.current) setImageBusy(false);
    }
  }
  async function save() {
    if (saveLock.current) return;
    saveLock.current = true;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await review({ ...identity, reportId: row._id, status, note, expectedRevision: revision });
      setRevision(revision + 1);
      setSaved(true);
    } catch (e) {
      setError(
        c(
          '未能保存。可能已有其他管理员修改；请加载最新记录后再试。',
          'Could not save. Another administrator may have changed this report. Load the latest record and retry.',
        ),
      );
    } finally {
      saveLock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <details className="border border-[#d5c8ac] bg-[#fff9e6] rounded p-4 min-w-0">
      <summary className="cursor-pointer min-h-[44px] flex flex-wrap items-center gap-3">
        <b>{row.kind === 'bug' ? c('遇到 Bug', 'Bug') : c('提个建议', 'Suggestion')}</b>
        <span>{labels[en ? 'en' : 'zh'][row.status]}</span>
        <time dateTime={new Date(row.createdAt).toISOString()}>
          {new Date(row.createdAt).toLocaleString(en ? 'en' : 'zh-CN')}
        </time>
        <span className="truncate max-w-[360px]">{row.description.slice(0, 65)}</span>
      </summary>
      <div className="grid gap-3 border-t border-[#d5c8ac] pt-4">
        <p className="whitespace-pre-wrap break-words">{row.description}</p>
        <dl className="grid gap-1 text-sm break-words">
          <div>
            {c('版本', 'Version')}: {row.diagnostics.release}
          </div>
          <div>
            {c('界面', 'Screen')}: {row.diagnostics.screen}
          </div>
          <div>
            {c('设备', 'Device')}: {row.diagnostics.device} · {row.diagnostics.locale}
          </div>
          {row.diagnostics.quest && (
            <div>
              {c('任务', 'Quest')}: {row.diagnostics.quest}
            </div>
          )}
        </dl>
        {row.hasScreenshot && (
          <div className="grid gap-2">
            {image ? (
              <img
                className="max-w-full max-h-[480px] object-contain"
                src={image}
                alt={c('玩家反馈截图', 'Player feedback screenshot')}
              />
            ) : (
              <button
                className="min-h-[44px] border p-2 w-fit"
                disabled={imageBusy}
                onClick={() => void loadImage()}
              >
                {imageBusy
                  ? c('加载截图……', 'Loading screenshot…')
                  : c('查看截图', 'View screenshot')}
              </button>
            )}
            {imageError && (
              <p role="alert">
                {c('截图加载失败，请重试。', 'Screenshot failed to load. Please retry.')}
              </p>
            )}
          </div>
        )}
        <label className="grid gap-1">
          {c('处理状态', 'Status')}
          <select
            disabled={busy}
            className="min-h-[44px] border p-2 w-fit"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as FeedbackStatus);
              setSaved(false);
            }}
          >
            {statuses.map((s) => (
              <option key={s} value={s}>
                {labels[en ? 'en' : 'zh'][s]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          {c('内部处理备注', 'Private handling note')}
          <textarea
            disabled={busy}
            maxLength={2000}
            className="border p-3 bg-white min-h-[90px]"
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              setSaved(false);
            }}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">{c('已保存', 'Saved')}</p>}
        <div className="flex gap-3 flex-wrap">
          <button
            className="min-h-[44px] border p-2 bg-white"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? c('保存中……', 'Saving…') : c('保存处理记录', 'Save review')}
          </button>
          {revision !== row.revision && !busy && (
            <button
              className="min-h-[44px] border p-2"
              onClick={() => {
                setRevision(row.revision);
                setStatus(row.status);
                setNote(row.adminNote ?? '');
                setError('');
              }}
            >
              {c('加载最新记录', 'Load latest record')}
            </button>
          )}
        </div>
      </div>
    </details>
  );
}
