import { useAction, useMutation, useQuery } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from './campusIdentity';
import { SupporterThanks } from './SponsorPanel';
import { PARTNER_POSTERS, partnerPosterUrl } from '../../../data/partnerPosters';
import {
  createSponsorScheduleDefaults,
  fromCampusDateTimeInput,
  toCampusDateTimeInput,
} from './sponsorAdmin';
import './SponsorAdmin.css';
import { boardAdminError } from './boardAdminErrors';

export type AcknowledgementRecord = FunctionReturnType<
  typeof api.sponsors.listAcknowledgementsForAdmin
>[number];
export type AcknowledgementForm = {
  campaignId?: Id<'sponsorCampaigns'>;
  expectedUpdatedAt?: number;
  sponsorName: string;
  sponsorNameEn: string;
  headlineZh: string;
  headlineEn: string;
  bodyZh: string;
  bodyEn: string;
  ctaUrl: string;
  permanent: boolean;
  startsAt: string;
  endsAt: string;
  artworkStorageId?: Id<'_storage'>;
  builtinLogo?: string;
  posterKey?: string;
  metricsPublic?: boolean;
  artworkUrl?: string;
  file?: File;
  published: boolean;
};
export function emptyAcknowledgement(): AcknowledgementForm {
  return {
    sponsorName: '',
    sponsorNameEn: '',
    headlineZh: '',
    headlineEn: '',
    bodyZh: '',
    bodyEn: '',
    ctaUrl: '',
    permanent: true,
    published: false,
    ...createSponsorScheduleDefaults(),
  };
}
function formFromRecord(record: AcknowledgementRecord): AcknowledgementForm {
  return {
    ...record,
    campaignId: record._id,
    expectedUpdatedAt: record.updatedAt,
    sponsorNameEn: record.sponsorNameEn || record.sponsorName,
    ctaUrl: record.ctaUrl || '',
    permanent: record.permanent ?? false,
    published: record.status === 'published',
    startsAt: record.permanent ? '' : toCampusDateTimeInput(record.startsAt),
    endsAt: record.permanent ? '' : toCampusDateTimeInput(record.endsAt),
    artworkUrl: record.artworkUrl || undefined,
  };
}
export function SponsorAdminSection({
  campusIdentityArgs,
}: {
  campusIdentityArgs: CampusIdentityArgs;
}) {
  const records = useQuery(api.sponsors.listAcknowledgementsForAdmin, campusIdentityArgs);
  const save = useAction(api.sponsors.saveAcknowledgement);
  const upload = useAction(api.sponsorArtwork.uploadLogo);
  const hide = useMutation(api.sponsors.archiveCampaign);
  const move = useMutation(api.sponsors.moveAcknowledgement);
  return (
    <SponsorAdminView
      records={records}
      onSave={async (form, publish) => {
        let artworkStorageId = form.artworkStorageId;
        let builtinLogo = form.builtinLogo;
        if (form.file) {
          artworkStorageId = await upload({
            bytes: await form.file.arrayBuffer(),
            ...campusIdentityArgs,
          });
          builtinLogo = undefined;
        }
        await save({
          ...campusIdentityArgs,
          campaignId: form.campaignId,
          expectedUpdatedAt: form.expectedUpdatedAt,
          sponsorName: form.sponsorName,
          sponsorNameEn: form.sponsorNameEn,
          headlineZh: form.headlineZh,
          headlineEn: form.headlineEn,
          bodyZh: form.bodyZh,
          bodyEn: form.bodyEn,
          ctaUrl: form.ctaUrl,
          permanent: form.permanent,
          startsAt: form.permanent ? 0 : fromCampusDateTimeInput(form.startsAt),
          endsAt: form.permanent ? Number.MAX_SAFE_INTEGER : fromCampusDateTimeInput(form.endsAt),
          artworkStorageId,
          builtinLogo,
          posterKey: form.posterKey ?? '',
          metricsPublic: form.metricsPublic ?? false,
          publish,
        });
      }}
      onHide={async (id) => {
        await hide({ campaignId: id, ...campusIdentityArgs });
      }}
      onMove={async (id, direction) => {
        await move({ campaignId: id, direction, ...campusIdentityArgs });
      }}
    />
  );
}

export function SponsorAdminView({
  records,
  onSave,
  onHide,
  onMove,
}: {
  records?: AcknowledgementRecord[];
  onSave: (form: AcknowledgementForm, publish: boolean) => Promise<void>;
  onHide: (id: Id<'sponsorCampaigns'>) => Promise<void>;
  onMove: (id: Id<'sponsorCampaigns'>, direction: 'up' | 'down') => Promise<void>;
}) {
  const { i18n } = useTranslation();
  const zh = i18n.resolvedLanguage?.startsWith('zh');
  const say = (cn: string, en: string) => (zh ? cn : en);
  const [form, setForm] = useState(emptyAcknowledgement);
  const artworkInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!form.file && artworkInputRef.current) artworkInputRef.current.value = '';
  }, [form.campaignId, form.file]);
  const [language, setLanguage] = useState<'zh' | 'en'>(zh ? 'zh' : 'en');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [fileUrl, setFileUrl] = useState<string>();
  useEffect(() => {
    if (!form.file) {
      setFileUrl(undefined);
      return;
    }
    const url = URL.createObjectURL(form.file);
    setFileUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [form.file]);
  function field<Key extends keyof AcknowledgementForm>(key: Key, value: AcknowledgementForm[Key]) {
    setForm((current) => ({ ...current, [key]: value }));
    setError('');
    setNotice('');
  }
  async function run(action: () => Promise<void>, message: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(message);
    } catch (err) {
      setError(boardAdminError(err, !!zh).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(publish: boolean) {
    if (!form.file && !form.artworkStorageId && !form.builtinLogo) {
      setError(say('请选择 Logo。', 'Choose a logo.'));
      return;
    }
    if (
      !form.permanent &&
      !(fromCampusDateTimeInput(form.startsAt) < fromCampusDateTimeInput(form.endsAt))
    ) {
      setError(say('结束时间需晚于开始时间。', 'End must be after start.'));
      return;
    }
    await run(
      async () => {
        await onSave(form, publish);
        setForm(emptyAcknowledgement());
      },
      publish
        ? say('已发布，游戏黑板会自动更新。', 'Published. The game board updates automatically.')
        : say('草稿已保存。', 'Draft saved.'),
    );
  }
  const preview = {
    id: 'preview',
    sponsorName:
      (language === 'zh' ? form.sponsorName : form.sponsorNameEn) || say('品牌名称', 'Brand name'),
    headline: language === 'zh' ? form.headlineZh : form.headlineEn,
    body: language === 'zh' ? form.bodyZh : form.bodyEn,
    artworkUrl: fileUrl || form.artworkUrl,
    posterUrl: partnerPosterUrl(form.posterKey),
    ctaUrl: form.ctaUrl,
    startsAt: 0,
    endsAt: Number.MAX_SAFE_INTEGER,
  };
  return (
    <section className="ack-admin">
      <div className="ack-admin-title">
        <h2>{say('伙伴精选', 'Partner selection')}</h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setForm(emptyAcknowledgement());
            setError('');
            setNotice('');
          }}
        >
          {say('新增支持方', 'Add supporter')}
        </button>
      </div>
      {error && (
        <p role="alert" className="ack-admin-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {records === undefined ? (
        <p role="status">{say('正在加载…', 'Loading…')}</p>
      ) : (
        <ul className="ack-admin-records">
          {records.map((record, index) => (
            <li key={record._id}>
              <span>
                <strong>
                  {zh ? record.sponsorName : record.sponsorNameEn || record.sponsorName}
                </strong>
                <small>
                  {record.status === 'draft'
                    ? say('草稿', 'Draft')
                    : record.status === 'archived'
                      ? say('已隐藏', 'Hidden')
                      : !record.permanent && record.endsAt <= Date.now()
                        ? say('已结束', 'Ended')
                        : record.startsAt > Date.now()
                          ? say('待展示', 'Scheduled')
                          : say('展示中', 'Visible')}
                </small>
              </span>
              <div className="ack-admin-actions">
                <button
                  type="button"
                  disabled={busy || index === 0}
                  aria-label={`${zh ? record.sponsorName : record.sponsorNameEn || record.sponsorName} ${say('上移', 'move up')}`}
                  onClick={() =>
                    void run(() => onMove(record._id, 'up'), say('顺序已更新。', 'Order updated.'))
                  }
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={busy || index === records.length - 1}
                  aria-label={`${zh ? record.sponsorName : record.sponsorNameEn || record.sponsorName} ${say('下移', 'move down')}`}
                  onClick={() =>
                    void run(
                      () => onMove(record._id, 'down'),
                      say('顺序已更新。', 'Order updated.'),
                    )
                  }
                >
                  ↓
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setForm(formFromRecord(record));
                    setError('');
                    setNotice('');
                  }}
                >
                  {say('编辑', 'Edit')}
                </button>
                {record.status === 'published' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => onHide(record._id),
                        say('已从黑板隐藏。', 'Hidden from the board.'),
                      )
                    }
                  >
                    {say('隐藏', 'Hide')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="ack-admin-editor">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit(true);
          }}
        >
          <fieldset disabled={busy}>
            <legend>
              {form.campaignId
                ? say('编辑支持方', 'Edit supporter')
                : say('新增支持方', 'Add supporter')}
            </legend>
            <label>
              Logo
              <input
                ref={artworkInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (
                    file &&
                    (file.size > 2 * 1024 * 1024 ||
                      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
                  ) {
                    setError(
                      say(
                        '请选择 2 MB 以内的 PNG、JPEG 或 WebP。',
                        'Choose a PNG, JPEG or WebP up to 2 MB.',
                      ),
                    );
                    event.target.value = '';
                    setForm((current) => ({ ...current, file: undefined }));
                    return;
                  }
                  field('file', file);
                }}
              />
              <small>
                {say(
                  'PNG、JPEG、WebP，最大 2 MB；自动保持原比例。',
                  'PNG, JPEG or WebP, up to 2 MB. Original proportions preserved.',
                )}
              </small>
            </label>
            <div className="ack-admin-fields">
              {(
                [
                  ['sponsorName', '品牌名称（中文）', 'Brand name (Chinese)', 80],
                  ['sponsorNameEn', '品牌名称（英文）', 'Brand name (English)', 80],
                  ['headlineZh', '一句话简介（中文）', 'Introduction (Chinese)', 80],
                  ['headlineEn', '一句话简介（英文）', 'Introduction (English)', 120],
                  ['bodyZh', '补充介绍（中文）', 'Further introduction (Chinese)', 1000],
                  ['bodyEn', '补充介绍（英文）', 'Further introduction (English)', 1500],
                ] as const
              ).map(([key, cn, en, max]) => (
                <label key={key}>
                  {say(cn, en)}
                  <input
                    required
                    maxLength={max}
                    value={form[key]}
                    onChange={(e) => field(key, e.target.value)}
                  />
                </label>
              ))}
            </div>
            <label>
              {say('官网链接', 'Website')}
              <input
                required
                type="url"
                placeholder="https://"
                value={form.ctaUrl}
                onChange={(e) => field('ctaUrl', e.target.value)}
              />
            </label>
            <label className="ack-admin-check">
              <input
                type="checkbox"
                checked={form.metricsPublic ?? false}
                onChange={(event) => field('metricsPublic', event.target.checked)}
              />
              {say(
                '记录并公开展示与互动数据',
                'Record and publish view and interaction statistics',
              )}
            </label>
            <label>
              {say('伙伴海报', 'Partner poster')}
              <select
                value={form.posterKey ?? ''}
                onChange={(event) => field('posterKey', event.target.value)}
              >
                <option value="">
                  {say('不使用海报（显示 Logo 与文案）', 'No poster (show logo and text)')}
                </option>
                {Object.entries(PARTNER_POSTERS).map(([key, poster]) => (
                  <option key={key} value={key}>
                    {say(poster.name, poster.nameEn)}
                  </option>
                ))}
              </select>
              <small>
                {say(
                  '海报内文字需单独修改图片；请确保海报与当前品牌一致。',
                  'Poster text is part of the image; choose the matching brand.',
                )}
              </small>
            </label>
            <label className="ack-admin-check">
              <input
                type="checkbox"
                checked={form.permanent}
                onChange={(e) => {
                  const schedule = createSponsorScheduleDefaults();
                  setForm((current) => ({
                    ...current,
                    permanent: e.target.checked,
                    startsAt: current.startsAt || schedule.startsAt,
                    endsAt: current.endsAt || schedule.endsAt,
                  }));
                }}
              />
              {say('长期展示', 'Display indefinitely')}
            </label>
            {!form.permanent && (
              <div className="ack-admin-fields">
                <label>
                  {say('开始时间（UTC+8）', 'Start (UTC+8)')}
                  <input
                    required
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(e) => field('startsAt', e.target.value)}
                  />
                </label>
                <label>
                  {say('结束时间（UTC+8）', 'End (UTC+8)')}
                  <input
                    required
                    type="datetime-local"
                    value={form.endsAt}
                    onChange={(e) => field('endsAt', e.target.value)}
                  />
                </label>
              </div>
            )}
            <div className="ack-admin-actions">
              {!form.published && (
                <button
                  type="button"
                  onClick={(event) => {
                    if (event.currentTarget.form?.reportValidity()) void submit(false);
                  }}
                >
                  {say('保存草稿', 'Save draft')}
                </button>
              )}
              <button type="submit" className="ack-admin-publish">
                {busy ? say('正在保存…', 'Saving…') : say('保存并发布', 'Save and publish')}
              </button>
            </div>
          </fieldset>
        </form>
        <aside className="ack-admin-preview">
          <div className="ack-admin-title">
            <h3>{say('游戏内预览', 'In-game preview')}</h3>
            <div className="ack-admin-actions">
              <button
                type="button"
                aria-pressed={language === 'zh'}
                onClick={() => setLanguage('zh')}
              >
                中文
              </button>
              <button
                type="button"
                aria-pressed={language === 'en'}
                onClick={() => setLanguage('en')}
              >
                EN
              </button>
            </div>
          </div>
          <SupporterThanks campaigns={[preview]} locale={language} />
        </aside>
      </div>
    </section>
  );
}
