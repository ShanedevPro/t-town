import { useAction, useQuery } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FunctionReturnType } from 'convex/server';
import type { Id } from '../../../convex/_generated/dataModel';
import { api } from '../../../convex/_generated/api';
import type { CampusIdentityArgs } from './campusIdentity';
import { SponsorAdminSection } from './SponsorAdminSection';
import { BoardContacts, type BoardContactView } from './BoardContacts';
import { fromCampusDateTimeInput, toCampusDateTimeInput } from './sponsorAdmin';
import './SponsorAdmin.css';
import { boardAdminError } from './boardAdminErrors';

export function BlackboardAdminSection({
  campusIdentityArgs,
}: {
  campusIdentityArgs: CampusIdentityArgs;
}) {
  const { i18n } = useTranslation();
  const zh = i18n.resolvedLanguage?.startsWith('zh');
  const [section, setSection] = useState<'thanks' | 'contact'>('thanks');
  return (
    <div className="ack-admin">
      <nav className="ack-admin-actions" aria-label={zh ? '黑板报设置' : 'Blackboard settings'}>
        <button
          type="button"
          aria-pressed={section === 'thanks'}
          onClick={() => setSection('thanks')}
        >
          {zh ? '特别鸣谢' : 'Special Thanks'}
        </button>
        <button
          type="button"
          aria-pressed={section === 'contact'}
          onClick={() => setSection('contact')}
        >
          {zh ? '联系我们' : 'Get in touch'}
        </button>
      </nav>
      {section === 'thanks' ? (
        <SponsorAdminSection campusIdentityArgs={campusIdentityArgs} />
      ) : (
        <ContactAdminSection identity={campusIdentityArgs} />
      )}
    </div>
  );
}
type Settings = FunctionReturnType<typeof api.blackboard.getContactsForAdmin>;
export type ContactForm = {
  email: string;
  emailEnabled: boolean;
  wechatEnabled: boolean;
  wechatTitleZh: string;
  wechatTitleEn: string;
  qrStorageId?: Id<'_storage'>;
  qrUrl?: string;
  expires: string;
  expectedUpdatedAt?: number;
  file?: File;
};
function initialForm(settings: Settings): ContactForm {
  return {
    email: settings?.email ?? '',
    emailEnabled: settings?.emailEnabled ?? true,
    wechatEnabled: settings?.wechatEnabled ?? true,
    wechatTitleZh: settings?.wechatTitleZh ?? '微信交流群',
    wechatTitleEn: settings?.wechatTitleEn ?? 'WeChat group',
    qrStorageId: settings?.qrStorageId,
    qrUrl: settings?.qrUrl ?? undefined,
    expires: settings?.qrExpiresAt ? toCampusDateTimeInput(settings.qrExpiresAt) : '',
    expectedUpdatedAt: settings?.updatedAt,
  };
}
function ContactAdminSection({ identity }: { identity: CampusIdentityArgs }) {
  const { i18n } = useTranslation();
  const zh = i18n.resolvedLanguage?.startsWith('zh');
  const settings = useQuery(api.blackboard.getContactsForAdmin, identity);
  const upload = useAction(api.blackboardArtwork.uploadQr);
  const save = useAction(api.blackboard.saveContacts);
  if (settings === undefined) return <p role="status">{zh ? '正在加载…' : 'Loading…'}</p>;
  return (
    <ContactAdminForm
      settings={settings}
      onSave={async (form) => {
        let qrStorageId = form.qrStorageId;
        if (form.file)
          qrStorageId = await upload({ ...identity, bytes: await form.file.arrayBuffer() });
        const result = await save({
          ...identity,
          email: form.email,
          emailEnabled: form.emailEnabled,
          wechatEnabled: form.wechatEnabled,
          wechatTitleZh: form.wechatTitleZh,
          wechatTitleEn: form.wechatTitleEn,
          qrStorageId,
          qrExpiresAt: form.expires ? fromCampusDateTimeInput(form.expires) : undefined,
          expectedUpdatedAt: form.expectedUpdatedAt,
        });
        return { ...result, qrStorageId };
      }}
    />
  );
}
export function ContactAdminForm({
  settings,
  onSave,
}: {
  settings: Settings;
  onSave: (
    form: ContactForm,
  ) => Promise<{ updatedAt: number; qrUrl: string | null; qrStorageId?: Id<'_storage'> }>;
}) {
  const { i18n } = useTranslation();
  const zh = !!i18n.resolvedLanguage?.startsWith('zh');
  const say = (cn: string, en: string) => (zh ? cn : en);
  const [form, setForm] = useState(() => initialForm(settings));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [saved, setSaved] = useState(false);
  const [previewLanguage, setPreviewLanguage] = useState<'zh' | 'en'>(zh ? 'zh' : 'en');
  const [fileUrl, setFileUrl] = useState<string>();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!form.file) {
      setFileUrl(undefined);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    const url = URL.createObjectURL(form.file);
    setFileUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [form.file]);
  function field<Key extends keyof ContactForm>(key: Key, value: ContactForm[Key]) {
    setForm((current) => ({ ...current, [key]: value }));
    setError('');
    setStale(false);
    setSaved(false);
  }
  const qrUrl = fileUrl || form.qrUrl;
  const email = form.emailEnabled ? form.email.trim() : undefined;
  const qrActive =
    form.wechatEnabled &&
    qrUrl &&
    (!form.expires || fromCampusDateTimeInput(form.expires) > Date.now());
  const preview: BoardContactView =
    email || qrActive
      ? {
          email: email || undefined,
          wechat: qrActive
            ? {
                title: previewLanguage === 'zh' ? form.wechatTitleZh : form.wechatTitleEn,
                qrUrl,
              }
            : undefined,
        }
      : null;
  return (
    <section className="ack-admin">
      <h2>{say('联系我们', 'Get in touch')}</h2>
      {error && (
        <p role="alert" className="ack-admin-error">
          {error}
        </p>
      )}
      {saved && (
        <p role="status">
          {say('已保存，游戏黑板会自动更新。', 'Saved. The game board updates automatically.')}
        </p>
      )}
      <div className="ack-admin-editor">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void (async () => {
              if (busy) return;
              setError('');
              setSaved(false);
              if (form.expires && !Number.isFinite(fromCampusDateTimeInput(form.expires))) {
                setError(say('请填写有效的到期时间。', 'Enter a valid expiry time.'));
                return;
              }
              setBusy(true);
              try {
                const result = await onSave(form);
                setForm((current) => ({
                  ...current,
                  expectedUpdatedAt: result.updatedAt,
                  qrStorageId: result.qrStorageId,
                  qrUrl: result.qrUrl ?? undefined,
                  file: undefined,
                }));
                setSaved(true);
              } catch (err) {
                const failure = boardAdminError(err, zh);
                setError(failure.message);
                setStale(failure.stale);
              } finally {
                setBusy(false);
              }
            })();
          }}
        >
          <fieldset disabled={busy}>
            <legend>{say('公开联系方式', 'Public contact details')}</legend>
            <label>
              {say('联系邮箱', 'Contact email')}
              <input
                type="email"
                maxLength={254}
                value={form.email}
                onChange={(e) => field('email', e.target.value)}
              />
              <small>
                {say(
                  '留空则不显示，support 邮箱注册好后再填写。',
                  'Leave blank to hide. Add your support address when it is ready.',
                )}
              </small>
            </label>
            <label className="ack-admin-check">
              <input
                type="checkbox"
                checked={form.emailEnabled}
                onChange={(e) => field('emailEnabled', e.target.checked)}
              />
              {say('显示邮箱', 'Show email')}
            </label>
            <div className="ack-admin-fields">
              <label>
                {say('微信群名称（中文）', 'Group name (Chinese)')}
                <input
                  required
                  maxLength={40}
                  value={form.wechatTitleZh}
                  onChange={(e) => field('wechatTitleZh', e.target.value)}
                />
              </label>
              <label>
                {say('微信群名称（英文）', 'Group name (English)')}
                <input
                  required
                  maxLength={80}
                  value={form.wechatTitleEn}
                  onChange={(e) => field('wechatTitleEn', e.target.value)}
                />
              </label>
            </div>
            <label>
              {say('微信群二维码', 'WeChat group QR image')}
              <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (
                    file &&
                    (file.size > 4 * 1024 * 1024 ||
                      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
                  ) {
                    setForm((current) => ({ ...current, file: undefined }));
                    e.target.value = '';
                    setError(
                      say(
                        '请选择 4 MB 以内的 PNG、JPEG 或 WebP。',
                        'Choose a PNG, JPEG or WebP up to 4 MB.',
                      ),
                    );
                    return;
                  }
                  field('file', file);
                }}
              />
              <small>
                {say(
                  '上传真实二维码原图，PNG、JPEG 或 WebP，最大 4 MB。',
                  'Upload the actual QR image. PNG, JPEG or WebP, up to 4 MB.',
                )}
              </small>
            </label>
            {qrUrl && (
              <div className="ack-admin-actions">
                <button
                  type="button"
                  onClick={() => {
                    setForm((current) => ({
                      ...current,
                      qrStorageId: undefined,
                      qrUrl: undefined,
                      file: undefined,
                      expires: '',
                    }));
                    setSaved(false);
                  }}
                >
                  {say('移除二维码', 'Remove QR image')}
                </button>
              </div>
            )}
            <label>
              {say('二维码到期时间（可选，UTC+8）', 'QR expiry (optional, UTC+8)')}
              <input
                type="datetime-local"
                value={form.expires}
                onChange={(e) => field('expires', e.target.value)}
              />
              <small>
                {say(
                  '到期后自动隐藏微信群入口，邮箱仍可使用。',
                  'The group entry is hidden after expiry. Email remains available.',
                )}
              </small>
            </label>
            <label className="ack-admin-check">
              <input
                type="checkbox"
                checked={form.wechatEnabled}
                onChange={(e) => field('wechatEnabled', e.target.checked)}
              />
              {say('显示微信群', 'Show WeChat group')}
            </label>
            <div className="ack-admin-actions">
              <button type="submit" className="ack-admin-publish">
                {busy ? say('正在保存…', 'Saving…') : say('保存设置', 'Save settings')}
              </button>
              {stale && (
                <button
                  type="button"
                  onClick={() => {
                    setForm(initialForm(settings));
                    setError('');
                    setStale(false);
                  }}
                >
                  {say('重新载入设置', 'Reload settings')}
                </button>
              )}
            </div>
          </fieldset>
        </form>
        <aside className="ack-admin-preview">
          <div className="ack-admin-title">
            <h3>{say('游戏内预览', 'In-game preview')}</h3>
            <div className="ack-admin-actions">
              <button
                type="button"
                aria-pressed={previewLanguage === 'zh'}
                onClick={() => setPreviewLanguage('zh')}
              >
                中文
              </button>
              <button
                type="button"
                aria-pressed={previewLanguage === 'en'}
                onClick={() => setPreviewLanguage('en')}
              >
                EN
              </button>
            </div>
          </div>
          {preview ? (
            <BoardContacts contact={preview} locale={previewLanguage} />
          ) : (
            <p>
              {say(
                '配置邮箱或二维码后，联系区会显示在特别鸣谢下方。',
                'Add an email or QR image to show this section below Special Thanks.',
              )}
            </p>
          )}
        </aside>
      </div>
    </section>
  );
}
