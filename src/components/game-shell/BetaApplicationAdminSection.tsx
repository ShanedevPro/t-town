import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { toastOnError } from '../../toasts';
import type { CampusIdentityArgs } from './campusIdentity';
import { Pill, PixelButton } from './shared';
import { InviteEmailStatus } from '../../admin/InviteEmailStatus';

type ApplicationStatus = 'submitted' | 'shortlisted' | 'approved' | 'not_selected' | 'withdrawn';

type Settings = {
  applicationsOpen: boolean;
  applicationRequired: boolean;
  waitlistOpen?: boolean;
  invitationLimitEnabled: boolean;
  currentCohort: string;
  totalCapacity: number;
  thuCapacity: number;
  pkuCapacity: number;
  inviteTtlDays: number;
  privacyConsentVersion: string;
  activeCounts: { total: number; thu: number; pku: number };
};

export function BetaApplicationAdminSection({
  campusIdentityArgs,
}: {
  campusIdentityArgs: CampusIdentityArgs;
}) {
  const { t, i18n } = useTranslation();
  const settings = useQuery(api.campusBetaApplications.getSettings, campusIdentityArgs);
  const [statusFilter, setStatusFilter] = useState<'all' | ApplicationStatus>('all');
  const [currentCohortOnly, setCurrentCohortOnly] = useState(false);
  const [timeRange, setTimeRange] = useState<'all' | '24h' | '7d' | '30d'>('all');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [inviteDraft, setInviteDraft] = useState<{
    email: string;
    inviteId: Id<'campusBetaInvites'>;
    expiresAt?: number;
  } | null>(null);
  const [copySucceeded, setCopySucceeded] = useState(false);
  const submittedAfter = useMemo(() => {
    const duration = {
      all: 0,
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
    }[timeRange];
    return duration === 0 ? undefined : Date.now() - duration;
  }, [timeRange]);
  const applications = usePaginatedQuery(
    api.campusBetaApplications.listApplications,
    {
      ...(statusFilter === 'all' ? {} : { status: statusFilter }),
      ...(currentCohortOnly && settings ? { cohort: settings.currentCohort } : {}),
      ...(submittedAfter === undefined ? {} : { submittedAfter }),
      ...campusIdentityArgs,
    },
    { initialNumItems: 12 },
  );
  const reviewApplication = useMutation(api.campusBetaApplications.reviewApplication);
  const issueInvite = useMutation(api.campusBetaApplications.issueInvite);
  const deleteApplication = useMutation(api.campusBetaApplications.deleteApplication);

  async function review(
    applicationId: string,
    status: 'shortlisted' | 'not_selected' | 'withdrawn',
  ) {
    if (busy) return;
    setBusy(`${status}:${applicationId}`);
    try {
      await toastOnError(
        reviewApplication({
          applicationId: applicationId as Id<'campusBetaApplications'>,
          status,
          internalNote: (
            notes[applicationId] ??
            applications.results.find((item) => String(item._id) === applicationId)?.internalNote ??
            ''
          ).trim(),
          ...campusIdentityArgs,
        }),
        {
          fallback: t('gameShell.admin.betaApplicationActionFailed'),
          language: i18n.resolvedLanguage,
        },
      );
    } finally {
      setBusy('');
    }
  }

  async function approve(applicationId: string) {
    if (busy) return;
    setBusy(`approve:${applicationId}`);
    try {
      const result = await toastOnError(
        issueInvite({
          applicationId: applicationId as Id<'campusBetaApplications'>,
          internalNote: (
            notes[applicationId] ??
            applications.results.find((item) => String(item._id) === applicationId)?.internalNote ??
            ''
          ).trim(),
          ...campusIdentityArgs,
        }),
        {
          fallback: t('gameShell.admin.betaApplicationApproveFailed'),
          language: i18n.resolvedLanguage,
        },
      );
      if (result.ok) {
        setCopySucceeded(false);
        setInviteDraft({
          email: result.value.email,
          expiresAt: result.value.expiresAt,
          inviteId: result.value.inviteId,
        });
      }
    } finally {
      setBusy('');
    }
  }

  async function remove(applicationId: string, email: string) {
    if (busy || !window.confirm(t('gameShell.admin.betaApplicationDeleteConfirm', { email }))) {
      return;
    }
    setBusy(`delete:${applicationId}`);
    try {
      await toastOnError(
        deleteApplication({
          applicationId: applicationId as Id<'campusBetaApplications'>,
          ...campusIdentityArgs,
        }),
        {
          fallback: t('gameShell.admin.betaApplicationDeleteFailed'),
          language: i18n.resolvedLanguage,
        },
      );
    } finally {
      setBusy('');
    }
  }

  async function copyInvitation() {
    if (!inviteDraft) return;
    const expiry = inviteDraft.expiresAt
      ? new Date(inviteDraft.expiresAt).toLocaleDateString(i18n.resolvedLanguage)
      : '';
    const result = await toastOnError(
      navigator.clipboard.writeText(
        t('gameShell.admin.betaInvitationTemplate', {
          email: inviteDraft.email,
          expiry,
          url: window.location.origin + '/ai-town/',
        }),
      ),
      {
        fallback: t('gameShell.admin.betaInvitationCopyFailed'),
        language: i18n.resolvedLanguage,
      },
    );
    setCopySucceeded(result.ok);
  }

  return (
    <section className="grid min-w-0 gap-3 border-t-[5px] border-[#24140d] pt-4">
      {settings ? (
        <details className="admin-settings">
          <summary>{t('admin.settings')}</summary>
          <BetaSettingsForm
            key={`${settings.currentCohort}:${settings.totalCapacity}:${settings.applicationsOpen}:${settings.invitationLimitEnabled}:${settings.applicationRequired}:${settings.waitlistOpen}`}
            settings={settings}
            campusIdentityArgs={campusIdentityArgs}
          />
        </details>
      ) : (
        <p>{t('gameShell.admin.loading')}</p>
      )}
      {inviteDraft ? (
        <div className="grid gap-2 border-[4px] border-[#24140d] bg-[#e4f0cd] p-3 sm:grid-cols-[1fr_auto]">
          <div>
            <p className="m-0 break-all">
              {t('gameShell.admin.betaInvitationReady', { email: inviteDraft.email })}
            </p>
            {inviteDraft.expiresAt ? (
              <p className="mb-0 mt-1 text-[#65412a]">
                {t('gameShell.admin.betaInvitationExpires', {
                  date: new Date(inviteDraft.expiresAt).toLocaleString(i18n.resolvedLanguage),
                })}
              </p>
            ) : null}
          </div>
          <InviteEmailStatus inviteId={inviteDraft.inviteId} identity={campusIdentityArgs} />
          <PixelButton tone="paper" onClick={() => void copyInvitation()}>
            {t(
              copySucceeded
                ? 'gameShell.admin.betaInvitationCopied'
                : 'gameShell.admin.betaInvitationCopy',
            )}
          </PixelButton>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <select
          aria-label={t('gameShell.admin.betaApplicationStatusFilter')}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
          className="min-h-[44px] border-[3px] border-[#24140d] bg-[#fff0bd] px-2 font-black"
        >
          <option value="all">{t('gameShell.admin.betaApplicationAllStatuses')}</option>
          {(['submitted', 'shortlisted', 'approved', 'not_selected', 'withdrawn'] as const).map(
            (status) => (
              <option key={status} value={status}>
                {t(`gameShell.admin.betaApplicationStatus.${status}`)}
              </option>
            ),
          )}
        </select>
        <select
          aria-label={t('gameShell.admin.betaApplicationTimeFilter')}
          value={timeRange}
          onChange={(event) => setTimeRange(event.target.value as typeof timeRange)}
          className="min-h-[44px] border-[3px] border-[#24140d] bg-[#fff0bd] px-2 font-black"
        >
          <option value="all">{t('gameShell.admin.betaApplicationTimeAll')}</option>
          <option value="24h">{t('gameShell.admin.betaApplicationTime24h')}</option>
          <option value="7d">{t('gameShell.admin.betaApplicationTime7d')}</option>
          <option value="30d">{t('gameShell.admin.betaApplicationTime30d')}</option>
        </select>
        <label className="flex min-h-[44px] items-center gap-2 border-[3px] border-[#24140d] bg-[#fff0bd] px-2">
          <input
            type="checkbox"
            checked={currentCohortOnly}
            onChange={(event) => setCurrentCohortOnly(event.target.checked)}
          />
          {t('gameShell.admin.betaApplicationCurrentCohortOnly')}
        </label>
      </div>
      {applications.status === 'LoadingFirstPage' ? <p>{t('gameShell.admin.loading')}</p> : null}
      <div className="admin-application-list">
        {applications.results.map((application) => {
          const applicationId = String(application._id);
          const reviewLocked =
            application.status === 'approved' || application.status === 'withdrawn';
          return (
            <details key={applicationId} className="admin-application">
              <summary>
                <div>
                  <p className="m-0 break-all text-sm">{application.email}</p>
                  <p className="mb-0 mt-1 text-[#65412a]">
                    {application.universityId} · {application.departmentStage || '-'}
                  </p>
                  <div className="mt-2">
                    <Pill tone={application.identityVerified ? 'green' : 'red'}>
                      {t(
                        application.identityVerified
                          ? 'gameShell.admin.betaApplicationIdentityVerified'
                          : 'gameShell.admin.betaApplicationIdentityUnverified',
                      )}
                    </Pill>
                  </div>
                </div>
                <Pill
                  tone={
                    application.status === 'approved'
                      ? 'green'
                      : application.status === 'not_selected'
                        ? 'red'
                        : 'amber'
                  }
                >
                  {t(`gameShell.admin.betaApplicationStatus.${application.status}`)}
                </Pill>
              </summary>
              <div className="admin-application-body">
                <p className="m-0 whitespace-pre-wrap font-system text-sm font-bold leading-relaxed">
                  {application.motivation || t('gameShell.admin.betaApplicationNotProvided')}
                </p>
                <p className="m-0 text-[#65412a]">
                  {application.featureInterests
                    .map(
                      (feature) =>
                        t(`entry.betaFeatures.${feature}`, { defaultValue: feature }) +
                        (feature === 'other' && application.featureInterestOther
                          ? `: ${application.featureInterestOther}`
                          : ''),
                    )
                    .join(' · ')}
                </p>
                <dl>
                  <dt>{t('admin.submitted')}</dt>
                  <dd>{new Date(application.createdAt).toLocaleString(i18n.resolvedLanguage)}</dd>
                  <dt>{t('admin.affiliation')}</dt>
                  <dd>{application.affiliationType}</dd>
                  <dt>{t('entry.betaApplicationDepartmentStage')}</dt>
                  <dd>
                    {application.departmentStage || t('gameShell.admin.betaApplicationNotProvided')}
                  </dd>
                  <dt>{t('entry.betaApplicationWechat')}</dt>
                  <dd className="whitespace-pre-wrap break-all">
                    {application.wechatId || t('gameShell.admin.betaApplicationNotProvided')}
                  </dd>
                  <dt>{t('entry.betaApplicationParticipationIntent')}</dt>
                  <dd>
                    {application.participationIntent
                      ? t(`entry.betaParticipationIntent.${application.participationIntent}`)
                      : t('gameShell.admin.betaApplicationNotRecorded')}
                  </dd>
                  {application.availability !== undefined ? (
                    <>
                      <dt>{t('gameShell.admin.betaApplicationLegacyAvailability')}</dt>
                      <dd>
                        {t(
                          `entry.betaAvailability.${({ one_session: 'oneSession', two_three_sessions: 'twoThreeSessions', four_plus_sessions: 'fourPlusSessions' } as Record<string, string>)[application.availability] ?? application.availability}`,
                          { defaultValue: application.availability },
                        )}
                      </dd>
                    </>
                  ) : null}
                  {application.feedbackCommitment !== undefined ? (
                    <>
                      <dt>{t('gameShell.admin.betaApplicationLegacyFeedback')}</dt>
                      <dd>{t(application.feedbackCommitment ? 'admin.yes' : 'admin.no')}</dd>
                    </>
                  ) : null}
                  {application.discoverySource !== undefined ? (
                    <>
                      <dt>{t('entry.betaApplicationDiscoverySource')}</dt>
                      <dd>
                        {application.discoverySource
                          ? t(`entry.betaDiscoverySources.${application.discoverySource}`, {
                              defaultValue: application.discoverySource,
                            })
                          : t('gameShell.admin.betaApplicationNotProvided')}
                        {application.discoverySource === 'other' && application.discoverySourceOther
                          ? `: ${application.discoverySourceOther}`
                          : ''}
                      </dd>
                    </>
                  ) : null}
                  <dt>{t('admin.consent')}</dt>
                  <dd>{application.privacyConsentVersion}</dd>
                </dl>
                <input
                  value={
                    reviewLocked
                      ? (application.internalNote ?? '')
                      : (notes[applicationId] ?? application.internalNote ?? '')
                  }
                  readOnly={reviewLocked}
                  onChange={(event) =>
                    setNotes((current) => ({ ...current, [applicationId]: event.target.value }))
                  }
                  maxLength={500}
                  aria-label={t('gameShell.admin.betaApplicationNotePlaceholder')}
                  placeholder={t('gameShell.admin.betaApplicationNotePlaceholder')}
                  className="min-h-[44px] border-[3px] border-[#24140d] bg-[#fff0bd] px-2 font-system text-sm font-bold outline-none"
                />
                <p className="m-0 text-sm text-[#65412a]">
                  {t(reviewLocked ? 'admin.noteReadOnly' : 'admin.noteSavesWithReview')}
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <PixelButton
                    tone="amber"
                    disabled={Boolean(busy) || reviewLocked}
                    loading={busy === `shortlisted:${applicationId}`}
                    onClick={() => void review(applicationId, 'shortlisted')}
                  >
                    {t('gameShell.admin.betaApplicationShortlist')}
                  </PixelButton>
                  <PixelButton
                    tone="green"
                    disabled={Boolean(busy) || reviewLocked || !application.identityVerified}
                    loading={busy === `approve:${applicationId}`}
                    onClick={() => void approve(applicationId)}
                  >
                    {t('gameShell.admin.betaApplicationApprove')}
                  </PixelButton>
                  <PixelButton
                    tone="paper"
                    disabled={Boolean(busy) || reviewLocked}
                    loading={busy === `not_selected:${applicationId}`}
                    onClick={() => void review(applicationId, 'not_selected')}
                  >
                    {t('gameShell.admin.betaApplicationNotSelected')}
                  </PixelButton>
                  <PixelButton
                    tone="red"
                    disabled={Boolean(busy)}
                    loading={busy === `delete:${applicationId}`}
                    onClick={() => void remove(applicationId, application.email)}
                  >
                    {t('gameShell.admin.betaApplicationDelete')}
                  </PixelButton>
                </div>
              </div>
            </details>
          );
        })}
      </div>
      {applications.results.length === 0 && applications.status === 'Exhausted' && (
        <div role="status" className="p-4">
          <p>{t('admin.noApplications')}</p>
          {(statusFilter !== 'all' || timeRange !== 'all' || currentCohortOnly) && (
            <button
              onClick={() => {
                setStatusFilter('all');
                setTimeRange('all');
                setCurrentCohortOnly(false);
              }}
            >
              {t('admin.clearFilters')}
            </button>
          )}
        </div>
      )}
      {applications.status === 'CanLoadMore' || applications.status === 'LoadingMore' ? (
        <PixelButton
          tone="paper"
          loading={applications.status === 'LoadingMore'}
          disabled={applications.status === 'LoadingMore'}
          onClick={() => applications.loadMore(12)}
        >
          {t('gameShell.admin.sponsorLoadMore')}
        </PixelButton>
      ) : null}
    </section>
  );
}

function BetaSettingsForm({
  settings,
  campusIdentityArgs,
}: {
  settings: Settings;
  campusIdentityArgs: CampusIdentityArgs;
}) {
  const { t, i18n } = useTranslation();
  const updateSettings = useMutation(api.campusBetaApplications.updateSettings);
  const [draft, setDraft] = useState(settings);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await toastOnError(
        updateSettings({
          applicationsOpen: draft.applicationsOpen,
          applicationRequired: draft.applicationRequired,
          waitlistOpen: draft.waitlistOpen ?? false,
          invitationLimitEnabled: draft.invitationLimitEnabled,
          currentCohort: draft.currentCohort,
          totalCapacity: draft.totalCapacity,
          thuCapacity: draft.thuCapacity,
          pkuCapacity: draft.pkuCapacity,
          inviteTtlDays: draft.inviteTtlDays,
          privacyConsentVersion: draft.privacyConsentVersion,
          ...campusIdentityArgs,
        }),
        {
          fallback: t('gameShell.admin.betaSettingsSaveFailed'),
          language: i18n.resolvedLanguage,
        },
      );
    } finally {
      setSaving(false);
    }
  }

  function setNumber(
    key: 'totalCapacity' | 'thuCapacity' | 'pkuCapacity' | 'inviteTtlDays',
    value: string,
  ) {
    setDraft((current) => ({ ...current, [key]: Number(value) }));
  }

  return (
    <div className="grid gap-3 border-[4px] border-[#24140d] bg-[#fff0bd] p-3 text-[#24140d]">
      <label className="flex min-h-[44px] items-center gap-2">
        <input
          type="checkbox"
          checked={draft.waitlistOpen ?? false}
          onChange={(event) =>
            setDraft((current) => ({ ...current, waitlistOpen: event.target.checked }))
          }
        />
        {t('waitlist.switch')}
      </label>
      <p className="m-0 text-sm">{t('waitlist.switchHint')}</p>
      <label className="flex min-h-[44px] items-center gap-2">
        <input
          type="checkbox"
          checked={draft.applicationRequired ?? true}
          onChange={(event) =>
            setDraft((current) => ({ ...current, applicationRequired: event.target.checked }))
          }
        />
        {t('gameShell.admin.betaApplicationRequired')}
      </label>
      <p className="m-0 text-sm leading-relaxed">
        {t('gameShell.admin.betaApplicationRequiredHint')}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-[44px] items-center gap-2">
          <input
            type="checkbox"
            checked={draft.applicationsOpen}
            onChange={(event) =>
              setDraft((current) => ({ ...current, applicationsOpen: event.target.checked }))
            }
          />
          {t('gameShell.admin.betaApplicationsOpen')}
        </label>
        <span>
          {t('gameShell.admin.betaActiveCounts', {
            total: settings.activeCounts.total,
            thu: settings.activeCounts.thu,
            pku: settings.activeCounts.pku,
          })}
        </span>
      </div>
      <label className="flex min-h-[44px] items-center gap-2">
        <input
          type="checkbox"
          checked={draft.invitationLimitEnabled}
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              invitationLimitEnabled: event.target.checked,
            }))
          }
        />
        {t('gameShell.admin.betaInvitationLimitEnabled')}
      </label>
      {!draft.invitationLimitEnabled ? (
        <p className="m-0">{t('gameShell.admin.betaInvitationsUnlimited')}</p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <SettingsInput
          label={t('gameShell.admin.betaCurrentCohort')}
          value={draft.currentCohort}
          onChange={(value) => setDraft((current) => ({ ...current, currentCohort: value }))}
        />
        {draft.invitationLimitEnabled ? (
          <>
            <SettingsInput
              label={t('gameShell.admin.betaTotalCapacity')}
              value={String(draft.totalCapacity)}
              type="number"
              onChange={(value) => setNumber('totalCapacity', value)}
            />
            <SettingsInput
              label={t('gameShell.admin.betaThuCapacity')}
              value={String(draft.thuCapacity)}
              type="number"
              onChange={(value) => setNumber('thuCapacity', value)}
            />
            <SettingsInput
              label={t('gameShell.admin.betaPkuCapacity')}
              value={String(draft.pkuCapacity)}
              type="number"
              onChange={(value) => setNumber('pkuCapacity', value)}
            />
          </>
        ) : null}
        <SettingsInput
          label={t('gameShell.admin.betaInviteTtlDays')}
          value={String(draft.inviteTtlDays)}
          type="number"
          onChange={(value) => setNumber('inviteTtlDays', value)}
        />
      </div>
      <PixelButton tone="green" onClick={() => void save()} disabled={saving} loading={saving}>
        {t('gameShell.admin.betaSettingsSave')}
      </PixelButton>
    </div>
  );
}

function SettingsInput({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'number';
}) {
  return (
    <label className="grid gap-1">
      {label}
      <input
        type={type}
        min={type === 'number' ? 0 : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-[44px] min-w-0 border-[3px] border-[#24140d] bg-[#fff9dc] px-2 font-system text-sm font-bold outline-none"
      />
    </label>
  );
}
