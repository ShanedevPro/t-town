import { useState, type ReactNode } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../convex/_generated/api';
import {
  betaFeatureInterests,
  betaDiscoverySources,
} from '../../../convex/campus/betaApplications';
import { BetaApplicationGroup } from './BetaApplicationGroup';

export type WaitlistAnswers = {
  schoolName: string;
  featureInterests: string[];
  featureInterestOther?: string;
  motivation?: string;
  wechatId?: string;
  discoverySource?: string;
  discoverySourceOther?: string;
  privacyConsentVersion: string;
};
export type WaitlistViewModel = {
  email: string;
  canApply: boolean;
  school: { id: string; nameZh: string; nameEn: string } | null;
  privacyConsentVersion: string;
  record: (Partial<WaitlistAnswers> & { status: string; schoolVerification?: string }) | null;
};

export function WaitlistPage({
  onSignOut,
  onDeleteAccount,
}: {
  onSignOut?: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
}) {
  const model = useQuery(api.campusWaitlist.getMy, {});
  const submit = useMutation(api.campusWaitlist.submit);
  const withdraw = useMutation(api.campusWaitlist.withdraw);
  const prepare = useMutation(api.campusAccountDeletion.prepareAccountDeletion);
  const cancelDeletion = useMutation(api.campusAccountDeletion.cancelPreparedAccountDeletion);
  const { t } = useTranslation();
  if (model === undefined) return <p role="status">{t('waitlist.loading')}</p>;
  return (
    <WaitlistView
      model={model}
      onSubmit={async (answers) => {
        await submit(answers);
      }}
      onWithdraw={async () => {
        await withdraw({});
      }}
      onSignOut={onSignOut}
      onDelete={
        onDeleteAccount
          ? async () => {
              const jobId = await prepare({});
              try {
                await onDeleteAccount();
              } catch (error) {
                await cancelDeletion({ jobId }).catch(() => undefined);
                throw error;
              }
              await onSignOut?.();
            }
          : undefined
      }
      group={<BetaApplicationGroup context="waitlist" />}
    />
  );
}

export function WaitlistView({
  model,
  onSubmit,
  onWithdraw,
  onSignOut,
  onDelete,
  group,
}: {
  model: WaitlistViewModel;
  onSubmit: (answers: WaitlistAnswers) => Promise<void>;
  onWithdraw: () => Promise<void>;
  onSignOut?: () => Promise<void>;
  onDelete?: () => Promise<void>;
  group?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const record = model.record;
  const withdrawn = record?.status === 'withdrawn';
  const formVisible = editing || (!record && model.canApply && !saved);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      const message = String(e);
      setError(
        t(
          /rate|too many/i.test(message)
            ? 'waitlist.rateLimited'
            : /contact support|another account/i.test(message)
              ? 'waitlist.collision'
              : 'waitlist.failed',
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  const button =
    'min-h-[44px] border-[3px] border-[#24140d] bg-[#fff0bd] px-3 py-2 font-bold disabled:opacity-50';
  return (
    <section className="grid w-full gap-4 text-[#24140d]" data-testid="waitlist-page">
      <header className="border-[3px] border-[#24140d] bg-[#fff0bd] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="m-0 text-xl font-black">
            {t(
              formVisible
                ? 'waitlist.title'
                : withdrawn
                  ? 'waitlist.withdrawn'
                  : record || saved
                    ? 'waitlist.received'
                    : 'waitlist.closed',
            )}
          </h1>
          <select
            aria-label="Language / 语言"
            className="bg-[#fff9dc] text-[#24140d]"
            value={i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh'}
            onChange={(e) => void i18n.changeLanguage(e.target.value)}
          >
            <option value="zh">中文</option>
            <option value="en">English</option>
          </select>
        </div>
        <p className="mb-0 text-sm leading-relaxed">
          {t(
            formVisible
              ? 'waitlist.intro'
              : withdrawn
                ? 'waitlist.withdrawnBody'
                : record || saved
                  ? 'waitlist.receivedBody'
                  : 'waitlist.closedBody',
          )}
        </p>
      </header>
      {error && (
        <p role="alert" className="m-0 text-[#8f2421]">
          {error}
        </p>
      )}
      {formVisible ? (
        <WaitlistForm
          key={`${record?.status ?? 'new'}:${model.email}`}
          model={model}
          busy={busy}
          onCancel={record ? () => setEditing(false) : undefined}
          onSubmit={(answers) =>
            run(async () => {
              await onSubmit(answers);
              setSaved(true);
              setEditing(false);
            })
          }
        />
      ) : (
        <>
          <div className="grid gap-3 border-[3px] border-[#24140d] bg-[#fff9dc] p-4">
            <p className="m-0 break-all">
              {t('waitlist.email')}: {model.email}
            </p>
            {record && (
              <>
                <p className="m-0">
                  {record.schoolName || t('waitlist.missing')} ·{' '}
                  {t(`waitlist.${record.schoolVerification || 'pending'}`)}
                </p>
                <p className="m-0">
                  {t('waitlist.answers')}:{' '}
                  {record.featureInterests?.length
                    ? record.featureInterests
                        .map((key) => t(`entry.betaFeatures.${key}`))
                        .join('、')
                    : t('waitlist.missing')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(!withdrawn || model.canApply) && (
                    <button className={button} disabled={busy} onClick={() => setEditing(true)}>
                      {t(withdrawn ? 'waitlist.resubmit' : 'waitlist.edit')}
                    </button>
                  )}
                  {!withdrawn && (
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(t('waitlist.withdrawConfirm'))) void run(onWithdraw);
                      }}
                    >
                      {t('waitlist.withdraw')}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          {record && !withdrawn && group}
        </>
      )}
      <footer className="flex flex-wrap gap-3 text-sm">
        {onSignOut && (
          <button className={button} disabled={busy} onClick={() => void run(onSignOut)}>
            {t('waitlist.signOut')}
          </button>
        )}
        {onDelete && (
          <button
            className={`${button} text-[#8f2421]`}
            disabled={busy}
            onClick={() => {
              if (window.confirm(t('waitlist.deleteConfirm'))) void run(onDelete);
            }}
          >
            {t('waitlist.delete')}
          </button>
        )}
      </footer>
    </section>
  );
}

function WaitlistForm({
  model,
  onSubmit,
  onCancel,
  busy,
}: {
  model: WaitlistViewModel;
  onSubmit: (answers: WaitlistAnswers) => Promise<void>;
  onCancel?: () => void;
  busy: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState<WaitlistAnswers>({
    ...model.record,
    schoolName: model.record?.schoolName || model.school?.nameZh || '',
    featureInterests: model.record?.featureInterests ?? [],
    privacyConsentVersion: model.privacyConsentVersion,
  });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const field =
    'min-h-[44px] w-full border-[3px] border-[#24140d] bg-[#fffdf0] px-3 py-2 text-[#24140d]';
  const label = 'grid gap-2 text-sm font-bold';
  function change(key: keyof WaitlistAnswers, value: string) {
    setDraft((old) => ({ ...old, [key]: value }));
  }
  return (
    <form
      className="grid gap-4 border-[3px] border-[#24140d] bg-[#fff9dc] p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (
          !consent ||
          !draft.schoolName.trim() ||
          !draft.featureInterests.length ||
          (draft.featureInterests.includes('other') && !draft.featureInterestOther?.trim()) ||
          (draft.discoverySource === 'other' && !draft.discoverySourceOther?.trim())
        ) {
          setError(t('waitlist.incomplete'));
          return;
        }
        setError('');
        const {
          schoolName,
          featureInterests,
          featureInterestOther,
          motivation,
          wechatId,
          discoverySource,
          discoverySourceOther,
        } = draft;
        void onSubmit({
          schoolName,
          featureInterests,
          featureInterestOther: featureInterests.includes('other')
            ? featureInterestOther
            : undefined,
          motivation,
          wechatId,
          discoverySource: discoverySource || undefined,
          discoverySourceOther: discoverySource === 'other' ? discoverySourceOther : undefined,
          privacyConsentVersion: model.privacyConsentVersion,
        });
      }}
    >
      <label className={label}>
        {t('waitlist.email')}
        <input className={field} value={model.email} readOnly />
      </label>
      <label className={label}>
        {t('waitlist.school')}
        <input
          className={field}
          value={
            model.school
              ? i18n.resolvedLanguage?.startsWith('en')
                ? model.school.nameEn
                : model.school.nameZh
              : draft.schoolName
          }
          readOnly={Boolean(model.school)}
          required
          maxLength={100}
          onChange={(e) => change('schoolName', e.target.value)}
        />
      </label>
      <p className="m-0 text-sm">
        {t(
          model.school
            ? 'waitlist.recognized'
            : model.record?.schoolVerification === 'verified'
              ? 'waitlist.verified'
              : 'waitlist.pending',
        )}
      </p>
      <fieldset className="grid gap-3 border-2 border-[#80613c] p-3">
        <legend className="px-1 text-sm font-bold">{t('waitlist.features')}</legend>
        {betaFeatureInterests.map((key) => (
          <label key={key} className="flex min-h-[36px] items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.featureInterests.includes(key)}
              onChange={(e) =>
                setDraft((old) => ({
                  ...old,
                  featureInterests: e.target.checked
                    ? [...old.featureInterests, key]
                    : old.featureInterests.filter((item) => item !== key),
                }))
              }
            />
            {t(`entry.betaFeatures.${key}`)}
          </label>
        ))}
        {draft.featureInterests.includes('other') && (
          <label className={label}>
            {t('waitlist.other')}
            <input
              className={field}
              required
              maxLength={100}
              value={draft.featureInterestOther || ''}
              onChange={(e) => change('featureInterestOther', e.target.value)}
            />
          </label>
        )}
      </fieldset>
      <label className={label}>
        {t('waitlist.motivation')}
        <textarea
          className={field}
          rows={3}
          maxLength={300}
          value={draft.motivation || ''}
          onChange={(e) => change('motivation', e.target.value)}
        />
      </label>
      <label className={label}>
        {t('waitlist.wechat')}
        <input
          className={field}
          maxLength={80}
          value={draft.wechatId || ''}
          onChange={(e) => change('wechatId', e.target.value)}
        />
      </label>
      <label className={label}>
        {t('entry.betaApplicationDiscoverySource')}
        <select
          className={field}
          value={draft.discoverySource || ''}
          onChange={(e) => change('discoverySource', e.target.value)}
        >
          <option value="">{t('entry.betaDiscoverySources.unselected')}</option>
          {betaDiscoverySources.map((key) => (
            <option value={key} key={key}>
              {t(`entry.betaDiscoverySources.${key}`)}
            </option>
          ))}
        </select>
      </label>
      {draft.discoverySource === 'other' && (
        <label className={label}>
          {t('entry.betaDiscoverySources.other')}
          <input
            className={field}
            required
            maxLength={120}
            value={draft.discoverySourceOther || ''}
            onChange={(e) => change('discoverySourceOther', e.target.value)}
          />
        </label>
      )}
      <label className="flex items-start gap-2 text-sm leading-relaxed">
        <input
          className="mt-1 shrink-0"
          type="checkbox"
          required
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span>
          {t('waitlist.consent')}{' '}
          <a
            className="text-[#176c91] underline"
            href="/ai-town/beta-privacy.html"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('waitlist.privacy')}
          </a>
        </span>
      </label>
      {error && (
        <p role="alert" className="m-0 text-[#8f2421]">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          disabled={busy}
          type="submit"
          className="min-h-[44px] border-[3px] border-[#24140d] bg-[#327b51] px-4 py-2 font-bold text-white disabled:opacity-50"
        >
          {t(
            busy
              ? 'waitlist.busy'
              : model.record && model.record.status !== 'withdrawn'
                ? 'waitlist.save'
                : 'waitlist.submit',
          )}
        </button>
        {onCancel && (
          <button type="button" disabled={busy} onClick={onCancel}>
            {t('waitlist.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}
