import { useAction, useMutation } from 'convex/react';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../../../convex/_generated/api';
import {
  FEEDBACK_MAX_IMAGE_BYTES,
  feedbackDescription,
  type FeedbackDiagnostics,
} from '../../../shared/gameFeedback';
import type { CampusIdentityArgs } from '../game-shell/campusIdentity';
import { GoldiePortrait } from '../goldie/GoldiePortrait';
import { withProgressDeadline } from '../goldie/useGoldieController';
import {
  clearFeedbackDraft,
  editFeedbackDraft,
  feedbackError,
  getFeedbackDraft,
} from './feedbackDraft';
import './feedback.css';
export function FeedbackForm({
  identity,
  accountKey,
  english,
  screen,
  quest,
  onBack,
  onBusy,
}: {
  identity: CampusIdentityArgs;
  accountKey: string;
  english: boolean;
  screen: string;
  quest?: string;
  onBack: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const owner = `${import.meta.env.VITE_CONVEX_URL}:${accountKey}`;
  const draft = getFeedbackDraft(owner);
  const [kind, setKind] = useState(draft.kind),
    [description, setDescription] = useState(draft.description);
  const [file, setFile] = useState(draft.file),
    [busy, setBusy] = useState(false),
    [sent, setSent] = useState(Boolean(draft.sent));
  const [error, setError] = useState(''),
    [preview, setPreview] = useState('');
  const submit = useMutation(api.gameFeedback.submit),
    upload = useAction(api.gameFeedbackArtwork.upload);
  const lock = useRef(false),
    live = useRef(true),
    fileRef = useRef<HTMLInputElement>(null),
    id = useId();
  const diagnostics = useRef<FeedbackDiagnostics>({
    release: String(import.meta.env.VITE_TTOWN_RELEASE_SHA || 'development'),
    screen,
    locale: english ? 'en' : 'zh',
    device: window.innerWidth < 700 ? 'mobile' : 'desktop',
    quest,
  });
  const c = (zh: string, en: string) => (english ? en : zh);
  useEffect(() => {
    live.current = true;
    return () => {
      if (draft.sent) clearFeedbackDraft(owner);
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const choose = (next: File | undefined) => {
    if (
      next &&
      (next.size > FEEDBACK_MAX_IMAGE_BYTES ||
        !['image/png', 'image/jpeg', 'image/webp'].includes(next.type))
    ) {
      setError(
        c(
          '请选择 2 MB 以内的 PNG、JPEG 或 WebP 图片。',
          'Choose a PNG, JPEG or WebP image under 2 MB.',
        ),
      );
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    editFeedbackDraft(draft, { file: next });
    setFile(next);
    setError('');
    if (!next && fileRef.current) fileRef.current.value = '';
  };
  async function send() {
    if (lock.current) return;
    try {
      feedbackDescription(description);
    } catch {
      setError(c('请填写 5–2,000 个字。', 'Please write 5–2,000 characters.'));
      return;
    }
    draft.attempted = true;
    lock.current = true;
    setBusy(true);
    onBusy?.(true);
    setError('');
    try {
      // Freeze the submitted payload so a late response cannot send edited text.
      const payload = {
        requestId: draft.requestId,
        kind: draft.kind,
        description: draft.description,
        file: draft.file,
        screenshotId: draft.uploadId,
      };
      await withProgressDeadline(
        (async () => {
          if (payload.file && !payload.screenshotId) {
            payload.screenshotId = await upload({
              ...identity,
              requestId: payload.requestId,
              bytes: await payload.file.arrayBuffer(),
            });
            if (draft.requestId === payload.requestId) draft.uploadId = payload.screenshotId;
          }
          await submit({
            ...identity,
            requestId: payload.requestId,
            kind: payload.kind,
            description: payload.description,
            diagnostics: diagnostics.current,
            screenshotId: payload.screenshotId,
          });
        })(),
      );
      draft.sent = true;
      draft.description = '';
      draft.file = undefined;
      draft.uploadId = undefined;
      if (live.current) {
        setSent(true);
        setFile(undefined);
      }
    } catch (e) {
      if (live.current) setError(feedbackError(e, english));
    } finally {
      lock.current = false;
      if (live.current) onBusy?.(false);
      if (live.current) setBusy(false);
    }
  }
  if (sent)
    return (
      <section className="gf-success" data-testid="feedback-success">
        <GoldiePortrait pose="happy" />
        <h2>{c('收到啦，谢谢你！', 'Thank you!')}</h2>
        <p role="status">
          {c(
            '谢谢你帮小镇变得更好。我们会查看这条反馈。',
            'Thanks for helping our town improve. We’ll review your feedback.',
          )}
        </p>
        <button
          className="gq-primary"
          onClick={() => {
            clearFeedbackDraft(owner);
            onBack();
          }}
        >
          {c('返回', 'Back')}
        </button>
      </section>
    );
  return (
    <form
      className="gf-form"
      data-testid="game-feedback-form"
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div className="gf-intro">
        <GoldiePortrait />
        <div>
          <h2>{c('帮小镇变得更好', 'Help our town improve')}</h2>
          <p>
            {c(
              '哪里不太对，或者有什么好点子？告诉我吧。',
              'Something went wrong, or have an idea? Tell us about it.',
            )}
          </p>
        </div>
      </div>
      <fieldset disabled={busy}>
        <legend>{c('反馈类型', 'Feedback type')}</legend>
        <div className="gf-kinds">
          {(['bug', 'suggestion'] as const).map((value) => (
            <label key={value} className={kind === value ? 'is-selected' : ''}>
              <input
                type="radio"
                name={`kind-${id}`}
                value={value}
                checked={kind === value}
                onChange={() => {
                  editFeedbackDraft(draft, { kind: value });
                  setKind(value);
                }}
              />
              {value === 'bug' ? c('遇到 Bug', 'Report a bug') : c('提个建议', 'Share an idea')}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="gf-description" htmlFor={`${id}-description`}>
        {c('发生了什么？', 'What happened?')}
        <textarea
          id={`${id}-description`}
          required
          minLength={5}
          maxLength={2000}
          rows={5}
          value={description}
          disabled={busy}
          placeholder={c('发生了什么？你原本希望怎样？', 'What happened, and what did you expect?')}
          onChange={(e) => {
            editFeedbackDraft(draft, { description: e.target.value });
            setDescription(e.target.value);
          }}
        />
      </label>
      <span className="gf-count">{description.length}/2000</span>
      <div className="gf-attachment">
        <label htmlFor={`${id}-image`}>{c('截图（选填）', 'Screenshot (optional)')}</label>
        <p>
          {c(
            'PNG / JPEG / WebP，最多 2 MB。请遮住不想分享的个人信息。',
            'PNG / JPEG / WebP, up to 2 MB. Hide personal details you don’t want to share.',
          )}
        </p>
        <input
          ref={fileRef}
          id={`${id}-image`}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          onChange={(e) => choose(e.target.files?.[0])}
        />
        {file && (
          <div className="gf-preview">
            <img src={preview} alt={c('所选截图预览', 'Selected screenshot preview')} />
            <span>{file.name}</span>
            <button
              type="button"
              className="gq-link"
              disabled={busy}
              onClick={() => choose(undefined)}
            >
              {c('移除', 'Remove')}
            </button>
          </div>
        )}
      </div>
      <p className="gf-privacy">
        {c(
          '反馈仅团队可见。会附上游戏版本、当前界面、任务、语言和设备类型，不包含聊天内容。',
          'Only the team can read this. We include the game version, screen, quest, language and device category, but no chat contents.',
        )}
      </p>
      {error && (
        <p role="alert" className="gf-error">
          {error}
        </p>
      )}
      <footer className="gf-actions">
        <button type="button" className="gq-link" disabled={busy} onClick={onBack}>
          {c('返回', 'Back')}
        </button>
        <button className="gq-primary" type="submit" disabled={busy}>
          {busy ? c('正在提交……', 'Submitting…') : c('提交反馈', 'Send feedback')}
        </button>
      </footer>
    </form>
  );
}
