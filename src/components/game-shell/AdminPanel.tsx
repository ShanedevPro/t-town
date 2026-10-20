import { ForumModeration } from './ForumPanel';
import { IssueCommentModeration } from './IssueDiscussion';
import { useAction, useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { toastOnError } from '../../toasts';
import { type CampusIdentityArgs } from './campusIdentity';
import { Info, Pill, PixelButton } from './shared';

type SocialModerationSignal = {
  signalId: Id<'campusSocialSignals'>;
  intent: string;
  promptAnswer: string;
  moderationReason: string | null;
  owner: { nickname: string; avatar: string } | null;
};

type SocialModerationReport = {
  reportId: Id<'campusSocialReports'>;
  reason: string;
  details: string | null;
  status: string;
  targetTable: string;
  targetSnapshot: string | null;
};

type SocialModerationQueue = {
  pendingSignals: SocialModerationSignal[];
  hiddenSignals: SocialModerationSignal[];
  reports: SocialModerationReport[];
};

export function AdminTools({
  section,
  campusIdentityArgs,
}: {
  section: 'moderation' | 'operations';
  campusIdentityArgs: CampusIdentityArgs;
}) {
  const { t, i18n } = useTranslation();
  const issues = useQuery(
    api.campusAdmin.listIssuesForAdmin,
    section === 'moderation' ? campusIdentityArgs : 'skip',
  );
  const councils = useQuery(
    api.campusAdmin.listCouncilStatusForAdmin,
    section === 'operations' ? campusIdentityArgs : 'skip',
  );
  const quotas = useQuery(
    api.campusAdmin.listQuotaStateForAdmin,
    section === 'operations' ? campusIdentityArgs : 'skip',
  );
  const failureStats = useQuery(
    api.campusAdmin.getOperationalFailureStats,
    section === 'operations'
      ? {
          windowHours: 24,
          ...campusIdentityArgs,
        }
      : 'skip',
  );
  const socialQueue = useQuery(
    api.campusSocial.listSocialReports,
    section === 'moderation' ? campusIdentityArgs : 'skip',
  ) as SocialModerationQueue | undefined;
  const hideIssue = useMutation(api.campusAdmin.hideIssue);
  const restoreIssue = useMutation(api.campusAdmin.restoreIssue);
  const retryFailedCouncil = useAction(api.campusAdmin.retryFailedCouncil);
  const hideSocialSignal = useMutation(api.campusSocial.hideSocialSignal);
  const restoreSocialSignal = useMutation(api.campusSocial.restoreSocialSignal);
  const banSocialSignalOwner = useMutation(api.campusSocial.banSocialSignalOwner);
  const resolveSocialReport = useMutation(api.campusSocial.resolveSocialReport);
  const [hideReasons, setHideReasons] = useState<Record<string, string>>({});
  const [socialReasons, setSocialReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');

  async function onHideIssue(issueId: string) {
    const reason = hideReasons[issueId]?.trim() ?? '';
    if (!reason || busy) return;
    setBusy(issueId);
    try {
      const result = await toastOnError(
        hideIssue({
          issueId: issueId as Id<'campusIssues'>,
          reason,
          ...campusIdentityArgs,
        }),
        {
          fallback: t('gameShell.admin.actionFailed'),
          language: i18n.resolvedLanguage,
        },
      );
      if (result.ok) {
        setHideReasons((current) => ({ ...current, [issueId]: '' }));
      }
    } finally {
      setBusy('');
    }
  }

  async function onRestoreIssue(issueId: string) {
    if (busy) return;
    setBusy(issueId);
    try {
      await toastOnError(
        restoreIssue({
          issueId: issueId as Id<'campusIssues'>,
          ...campusIdentityArgs,
        }),
        {
          fallback: t('gameShell.admin.actionFailed'),
          language: i18n.resolvedLanguage,
        },
      );
    } finally {
      setBusy('');
    }
  }

  async function onRetryCouncil(dateKey?: string) {
    if (busy) return;
    setBusy('council');
    try {
      await toastOnError(retryFailedCouncil({ dateKey, ...campusIdentityArgs }), {
        fallback: t('gameShell.admin.actionFailed'),
        language: i18n.resolvedLanguage,
      });
    } finally {
      setBusy('');
    }
  }

  async function onHideSocialSignal(signalId: string) {
    const reason = socialReasons[signalId]?.trim() ?? '';
    const busyKey = `social-signal:${signalId}`;
    if (!reason || busy) return;
    setBusy(busyKey);
    try {
      const result = await toastOnError(
        hideSocialSignal({
          signalId: signalId as Id<'campusSocialSignals'>,
          reason,
          ...campusIdentityArgs,
        }),
        {
          fallback: t('gameShell.admin.actionFailed'),
          language: i18n.resolvedLanguage,
        },
      );
      if (result.ok) {
        setSocialReasons((current) => ({ ...current, [signalId]: '' }));
      }
    } finally {
      setBusy('');
    }
  }

  async function onResolveSocialReport(
    reportId: string,
    resolution: 'resolved' | 'dismissed',
    hideTarget = false,
  ) {
    const busyKey = `social-report:${reportId}`;
    if (busy) return;
    setBusy(busyKey);
    try {
      await toastOnError(
        resolveSocialReport({
          reportId: reportId as Id<'campusSocialReports'>,
          resolution,
          hideTarget,
          ...campusIdentityArgs,
        }),
        {
          fallback: t('gameShell.admin.actionFailed'),
          language: i18n.resolvedLanguage,
        },
      );
    } finally {
      setBusy('');
    }
  }

  async function onRestoreSocialSignal(signalId: string) {
    const busyKey = `social-restore:${signalId}`;
    if (busy) return;
    setBusy(busyKey);
    try {
      await toastOnError(
        restoreSocialSignal({
          signalId: signalId as Id<'campusSocialSignals'>,
          ...campusIdentityArgs,
        }),
        {
          fallback: t('gameShell.admin.actionFailed'),
          language: i18n.resolvedLanguage,
        },
      );
    } finally {
      setBusy('');
    }
  }

  async function onBanSocialSignalOwner(signalId: string) {
    const reason = socialReasons[signalId]?.trim() ?? '';
    const busyKey = `social-ban:${signalId}`;
    if (!reason || busy) return;
    setBusy(busyKey);
    try {
      await toastOnError(
        banSocialSignalOwner({
          signalId: signalId as Id<'campusSocialSignals'>,
          reason,
          ...campusIdentityArgs,
        }),
        {
          fallback: t('gameShell.admin.actionFailed'),
          language: i18n.resolvedLanguage,
        },
      );
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <div className="grid min-w-0 gap-4 text-xs font-black">
        <div className="grid min-w-0 gap-3">
          {section === 'moderation' && (
            <section className="grid min-w-0 content-start gap-3">
              <Info
                title={t('gameShell.admin.issuesTitle')}
                text={t('gameShell.admin.issuesBody')}
              />
              <div className="grid max-h-[52vh] gap-2 overflow-auto">
                {issues === undefined && (
                  <p className="m-0 text-[#65412a]">{t('gameShell.admin.loading')}</p>
                )}
                {issues?.map((issue) => {
                  const issueId = issue._id as string;
                  const visibility = issue.visibility ?? 'visible';
                  return (
                    <article
                      key={issueId}
                      className="grid gap-2 border-[4px] border-[#24140d] bg-[#fff9dc] p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="m-0 text-lg">{issue.title}</h3>
                          <p className="m-0 text-[#65412a]">
                            {issue.status} / {issue.supportCount}-{issue.opposeCount}
                          </p>
                        </div>
                        <Pill tone={visibility === 'hidden' ? 'red' : 'green'}>{visibility}</Pill>
                      </div>
                      {visibility === 'hidden' ? (
                        <PixelButton
                          tone="green"
                          onClick={() => void onRestoreIssue(issueId)}
                          disabled={busy === issueId}
                          testId="webgame-admin-restore-issue"
                        >
                          {t('gameShell.admin.restoreIssue')}
                        </PixelButton>
                      ) : (
                        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                          <input
                            value={hideReasons[issueId] ?? ''}
                            onChange={(event) =>
                              setHideReasons((current) => ({
                                ...current,
                                [issueId]: event.target.value,
                              }))
                            }
                            data-testid="webgame-admin-hide-reason"
                            aria-label={t('gameShell.admin.hideReasonPlaceholder')}
                            className="border-[3px] border-[#24140d] bg-[#fff0bd] px-2 py-1 text-xs font-black outline-none"
                            placeholder={t('gameShell.admin.hideReasonPlaceholder')}
                          />
                          <PixelButton
                            tone="red"
                            onClick={() => void onHideIssue(issueId)}
                            disabled={busy === issueId || !hideReasons[issueId]?.trim()}
                            testId="webgame-admin-hide-issue"
                          >
                            {t('gameShell.admin.hideIssue')}
                          </PixelButton>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              <ForumModeration
                identity={campusIdentityArgs}
                language={i18n.resolvedLanguage?.startsWith('zh') ? 'zh' : 'en'}
              />
              <IssueCommentModeration
                identity={campusIdentityArgs}
                language={i18n.resolvedLanguage?.startsWith('zh') ? 'zh' : 'en'}
              />
              <SocialModerationSection
                queue={socialQueue}
                reasons={socialReasons}
                busy={busy}
                setReasons={setSocialReasons}
                onHide={onHideSocialSignal}
                onRestore={onRestoreSocialSignal}
                onBan={onBanSocialSignalOwner}
                onResolveReport={onResolveSocialReport}
              />
            </section>
          )}

          {section === 'operations' && (
            <aside className="grid min-w-0 content-start gap-3">
              <section className="grid gap-2 border-[4px] border-[#24140d] bg-[#fff9dc] p-3">
                <h3 className="m-0 text-lg">{t('gameShell.admin.failureStatsTitle')}</h3>
                {failureStats === undefined ? (
                  <p className="m-0 text-[#65412a]">{t('gameShell.admin.loading')}</p>
                ) : (
                  <div className="grid gap-1 text-[#65412a]">
                    <p className="m-0">
                      {t('gameShell.admin.aiFailureStats', {
                        failed: failureStats.aiFailures,
                        total: failureStats.chatTurns,
                        rate: Math.round(failureStats.aiFailureRate * 100),
                      })}
                    </p>
                    <p className="m-0">
                      {t('gameShell.admin.councilFailureStats', {
                        failed: failureStats.councilFailures,
                        total: failureStats.councilRuns,
                      })}
                    </p>
                  </div>
                )}
              </section>
              <section className="grid gap-2 border-[4px] border-[#24140d] bg-[#fff9dc] p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-lg">{t('gameShell.admin.councilTitle')}</h3>
                </div>
                {councils?.slice(0, 3).map((council) => (
                  <div
                    key={council._id}
                    className="grid gap-1 border-[3px] border-[#24140d] bg-[#fff0bd] p-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#65412a]">
                        {council.dateKey} / {council.status}
                      </span>
                      {council.status === 'failed' && (
                        <PixelButton
                          tone="purple"
                          onClick={() => void onRetryCouncil(council.dateKey)}
                          disabled={busy === 'council'}
                          testId="webgame-admin-retry-council"
                        >
                          {t('gameShell.admin.retryCouncil')}
                        </PixelButton>
                      )}
                    </div>
                    {council.hasFailure && (
                      <p className="m-0 text-[#65412a]">{t('gameShell.admin.councilFailed')}</p>
                    )}
                  </div>
                ))}
              </section>

              <section className="grid gap-2 border-[4px] border-[#24140d] bg-[#fff9dc] p-3">
                <h3 className="m-0 text-lg">{t('gameShell.admin.quotaTitle')}</h3>
                {quotas?.slice(0, 8).map((quota) => (
                  <p key={quota._id} className="m-0 text-[#65412a]">
                    {quota.tokenIdentifier}: {quota.issuePublishAttempts}/{quota.issueDraftAttempts}
                    /{quota.chatMessageAttempts}
                  </p>
                ))}
              </section>
            </aside>
          )}
        </div>
      </div>
    </>
  );
}

function SocialModerationSection({
  queue,
  reasons,
  busy,
  setReasons,
  onHide,
  onRestore,
  onBan,
  onResolveReport,
}: {
  queue: SocialModerationQueue | undefined;
  reasons: Record<string, string>;
  busy: string;
  setReasons: (update: (current: Record<string, string>) => Record<string, string>) => void;
  onHide: (signalId: string) => Promise<void>;
  onRestore: (signalId: string) => Promise<void>;
  onBan: (signalId: string) => Promise<void>;
  onResolveReport: (
    reportId: string,
    resolution: 'resolved' | 'dismissed',
    hideTarget?: boolean,
  ) => Promise<void>;
}) {
  const { t } = useTranslation();

  return (
    <section className="grid gap-2 border-[4px] border-[#24140d] bg-[#fff9dc] p-3">
      <Info title={t('gameShell.admin.socialTitle')} text={t('gameShell.admin.socialBody')} />
      {queue === undefined && <p className="m-0 text-[#65412a]">{t('gameShell.admin.loading')}</p>}
      {queue &&
        queue.pendingSignals.length === 0 &&
        queue.hiddenSignals.length === 0 &&
        queue.reports.length === 0 && (
          <p className="m-0 text-[#65412a]">{t('gameShell.admin.noSocialQueue')}</p>
        )}
      {[
        ...(queue?.pendingSignals ?? []).map((signal) => ({
          ...signal,
          queueState: 'pending' as const,
        })),
        ...(queue?.hiddenSignals ?? []).map((signal) => ({
          ...signal,
          queueState: 'hidden' as const,
        })),
      ].map((signal) => {
        const isHidden = signal.queueState === 'hidden';
        const actionBusy =
          busy === `${isHidden ? 'social-restore' : 'social-signal'}:${signal.signalId}`;
        return (
          <article
            key={`${signal.queueState}:${signal.signalId}`}
            className={`grid gap-2 border-[3px] border-[#24140d] p-2 ${
              isHidden ? 'bg-[#f1d49d]' : 'bg-[#fff0bd]'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <b>{signal.owner?.nickname ?? t('gameShell.admin.unknownSocialOwner')}</b>
                <p className="m-0 text-[#65412a]">{signal.intent}</p>
              </div>
              <Pill tone={isHidden ? 'neutral' : 'amber'}>
                {t(isHidden ? 'gameShell.admin.hiddenSignal' : 'gameShell.admin.pendingSignal')}
              </Pill>
            </div>
            <p className="m-0 whitespace-pre-wrap break-words text-[#65412a]">
              {signal.promptAnswer}
            </p>
            {signal.moderationReason && (
              <p className="m-0 text-[#65412a]">{signal.moderationReason}</p>
            )}
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <input
                value={reasons[signal.signalId] ?? ''}
                onChange={(event) =>
                  setReasons((current) => ({
                    ...current,
                    [signal.signalId]: event.target.value,
                  }))
                }
                aria-label={t('gameShell.admin.hideReasonPlaceholder')}
                className="border-[3px] border-[#24140d] bg-[#fff9dc] px-2 py-1 text-xs font-black outline-none"
                placeholder={t('gameShell.admin.hideReasonPlaceholder')}
              />
              <PixelButton
                tone={isHidden ? 'green' : 'red'}
                onClick={() =>
                  void (isHidden ? onRestore(signal.signalId) : onHide(signal.signalId))
                }
                disabled={actionBusy || (!isHidden && !reasons[signal.signalId]?.trim())}
                testId={
                  isHidden
                    ? 'webgame-admin-restore-social-signal'
                    : 'webgame-admin-hide-social-signal'
                }
              >
                {t(isHidden ? 'gameShell.admin.restoreSignal' : 'gameShell.admin.hideSignal')}
              </PixelButton>
              <PixelButton
                tone="purple"
                onClick={() => void onBan(signal.signalId)}
                disabled={
                  busy === `social-ban:${signal.signalId}` || !reasons[signal.signalId]?.trim()
                }
                testId={
                  isHidden
                    ? 'webgame-admin-ban-hidden-social-owner'
                    : 'webgame-admin-ban-social-owner'
                }
              >
                {t('gameShell.admin.banSocialOwner')}
              </PixelButton>
            </div>
          </article>
        );
      })}
      {queue?.reports.map((report) => {
        const actionBusy = busy === `social-report:${report.reportId}`;
        return (
          <article
            key={report.reportId}
            className="grid gap-2 border-[3px] border-[#24140d] bg-[#fff0bd] p-2"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <b>{t('gameShell.admin.reportedSignal')}</b>
                <p className="m-0 text-[#65412a]">{report.reason}</p>
              </div>
              <Pill tone="red">{report.status}</Pill>
            </div>
            {report.details && (
              <p className="m-0 whitespace-pre-wrap break-words text-[#65412a]">{report.details}</p>
            )}
            {report.targetSnapshot && (
              <div className="border-2 border-[#8d6036] bg-[#fff8df] p-2">
                <b>Moderation evidence</b>
                <p className="m-0 whitespace-pre-wrap break-words text-[#65412a]">
                  {report.targetSnapshot}
                </p>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <PixelButton
                tone="green"
                onClick={() => void onResolveReport(report.reportId, 'dismissed')}
                disabled={actionBusy}
                testId="webgame-admin-dismiss-social-report"
              >
                {t('gameShell.admin.dismissReport')}
              </PixelButton>
              <PixelButton
                tone="amber"
                onClick={() => void onResolveReport(report.reportId, 'resolved')}
                disabled={actionBusy}
                testId="webgame-admin-resolve-social-report"
              >
                {t('gameShell.admin.resolveReport')}
              </PixelButton>
              {report.targetTable === 'campusSocialSignals' && (
                <PixelButton
                  tone="red"
                  onClick={() => void onResolveReport(report.reportId, 'resolved', true)}
                  disabled={actionBusy}
                  testId="webgame-admin-resolve-hide-social-report"
                >
                  {t('gameShell.admin.resolveAndHide')}
                </PixelButton>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
