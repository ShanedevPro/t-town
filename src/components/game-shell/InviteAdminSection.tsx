import { useMutation, usePaginatedQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../convex/_generated/api';
import { toastOnError } from '../../toasts';
import type { CampusIdentityArgs } from './campusIdentity';
import { Pill, PixelButton } from './shared';
import { InviteEmailStatus } from '../../admin/InviteEmailStatus';

type InviteStatus = 'invited' | 'used' | 'expired' | 'revoked';

export function InviteAdminSection({
  campusIdentityArgs,
}: {
  campusIdentityArgs: CampusIdentityArgs;
}) {
  const { t, i18n } = useTranslation();
  const [emails, setEmails] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InviteStatus>('all');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const invites = usePaginatedQuery(
    api.campusInvites.listInvites,
    {
      ...(statusFilter === 'all' ? {} : { status: statusFilter }),
      ...campusIdentityArgs,
    },
    { initialNumItems: 20 },
  );
  const importInvites = useMutation(api.campusInvites.importInvites);
  const revokeInvite = useMutation(api.campusInvites.revokeInvite);
  const markInviteSent = useMutation(api.campusBetaApplications.markInviteSent);
  const extendInvite = useMutation(api.campusBetaApplications.extendInvite);
  const expireInvite = useMutation(api.campusBetaApplications.expireInvite);

  async function onImport() {
    const parsed = [
      ...new Set(
        emails
          .split(/[\s,;]+/)
          .map((email) => email.trim())
          .filter(Boolean),
      ),
    ];
    if (!parsed.length || busy) return;
    setBusy('import');
    setMessage('');
    const result = await toastOnError(importInvites({ emails: parsed, ...campusIdentityArgs }), {
      fallback: t('gameShell.admin.inviteImportFailed'),
      language: i18n.resolvedLanguage,
    });
    if (result.ok) {
      setEmails('');
      setMessage(
        t('gameShell.admin.inviteImportResult', {
          created: result.value.created,
          restored: result.value.restored,
          unchanged: result.value.unchanged,
        }),
      );
    }
    setBusy('');
  }

  async function onRevoke(email: string) {
    if (busy || !window.confirm(t('gameShell.admin.inviteRevokeConfirm', { email }))) return;
    setBusy(email);
    await toastOnError(revokeInvite({ email, ...campusIdentityArgs }), {
      fallback: t('gameShell.admin.inviteRevokeFailed'),
      language: i18n.resolvedLanguage,
    });
    setBusy('');
  }

  async function onInviteAction(email: string, action: 'sent' | 'extend' | 'expire') {
    if (busy) return;
    const busyKey = `${action}:${email}`;
    setBusy(busyKey);
    const operation: Promise<unknown> =
      action === 'sent'
        ? markInviteSent({ email, ...campusIdentityArgs })
        : action === 'extend'
          ? extendInvite({ email, days: 7, ...campusIdentityArgs })
          : expireInvite({ email, ...campusIdentityArgs });
    await toastOnError(operation, {
      fallback: t('gameShell.admin.inviteActionFailed'),
      language: i18n.resolvedLanguage,
    });
    setBusy('');
  }

  return (
    <section className="grid min-w-0 gap-3 border-t-[5px] border-[#24140d] pt-4">
      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(320px,.8fr)]">
        <div className="grid content-start gap-2 border-[4px] border-[#24140d] bg-[#fff9dc] p-3">
          <label className="grid gap-1">
            <span>{t('gameShell.admin.inviteEmails')}</span>
            <textarea
              rows={6}
              value={emails}
              onChange={(event) => setEmails(event.target.value)}
              placeholder={t('gameShell.admin.inviteEmailsPlaceholder')}
              className="w-full border-[3px] border-[#24140d] bg-[#fff0bd] p-2 text-xs font-black outline-none"
              disabled={Boolean(busy)}
            />
          </label>
          <PixelButton
            tone="green"
            onClick={() => void onImport()}
            disabled={!emails.trim() || Boolean(busy)}
            loading={busy === 'import'}
          >
            {t('gameShell.admin.inviteImport')}
          </PixelButton>
          {message && (
            <p className="m-0 text-[#2f7d4f]" role="status">
              {message}
            </p>
          )}
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              aria-label={t('gameShell.admin.inviteStatusFilter')}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
              className="min-h-[44px] border-[3px] border-[#24140d] bg-[#fff0bd] px-2 font-black"
            >
              <option value="all">{t('gameShell.admin.inviteAllStatuses')}</option>
              <option value="invited">{t('gameShell.admin.inviteStatus.invited')}</option>
              <option value="used">{t('gameShell.admin.inviteStatus.used')}</option>
              <option value="expired">{t('gameShell.admin.inviteStatus.expired')}</option>
              <option value="revoked">{t('gameShell.admin.inviteStatus.revoked')}</option>
            </select>
          </div>
          {invites.status === 'LoadingFirstPage' && <p>{t('gameShell.admin.loading')}</p>}
          <div className="grid max-h-[48vh] gap-2 overflow-auto">
            {invites.results.map((invite) => (
              <article
                key={invite._id}
                className="grid gap-1 border-[3px] border-[#24140d] bg-[#fff9dc] p-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-all">{invite.email}</span>
                  <Pill
                    tone={
                      invite.status === 'revoked' || invite.status === 'expired'
                        ? 'red'
                        : invite.status === 'used'
                          ? 'green'
                          : 'amber'
                    }
                  >
                    {t(`gameShell.admin.inviteStatus.${invite.status}`)}
                  </Pill>
                </div>
                <span className="text-[#65412a]">{invite.universityId}</span>
                {invite.cohort ? <span className="text-[#65412a]">{invite.cohort}</span> : null}
                {invite.expiresAt && invite.status !== 'used' ? (
                  <span className="text-[#65412a]">
                    {t('gameShell.admin.inviteExpiresAt', {
                      date: new Date(invite.expiresAt).toLocaleString(i18n.resolvedLanguage),
                    })}
                  </span>
                ) : null}
                {invite.sentAt ? (
                  <span className="text-[#65412a]">
                    {t('gameShell.admin.inviteSentAt', {
                      date: new Date(invite.sentAt).toLocaleString(i18n.resolvedLanguage),
                    })}
                  </span>
                ) : null}
                {invite.status === 'invited' ? (
                  <div className="grid gap-2 sm:grid-cols-3">
                    {!(
                      invite.emailQueuedGeneration !== undefined &&
                      invite.emailQueuedGeneration === invite.emailGeneration
                    ) && (
                      <PixelButton
                        tone="green"
                        disabled={Boolean(busy) || Boolean(invite.sentAt)}
                        loading={busy === `sent:${invite.email}`}
                        onClick={() => void onInviteAction(invite.email, 'sent')}
                      >
                        {t('gameShell.admin.inviteMarkSent')}
                      </PixelButton>
                    )}
                    <PixelButton
                      tone="amber"
                      disabled={Boolean(busy)}
                      loading={busy === `extend:${invite.email}`}
                      onClick={() => void onInviteAction(invite.email, 'extend')}
                    >
                      {t('gameShell.admin.inviteExtendSevenDays')}
                    </PixelButton>
                    <PixelButton
                      tone="paper"
                      disabled={Boolean(busy)}
                      loading={busy === `expire:${invite.email}`}
                      onClick={() => void onInviteAction(invite.email, 'expire')}
                    >
                      {t('gameShell.admin.inviteExpireNow')}
                    </PixelButton>
                  </div>
                ) : null}
                {invite.status === 'expired' ? (
                  <PixelButton
                    tone="amber"
                    disabled={Boolean(busy)}
                    loading={busy === `extend:${invite.email}`}
                    onClick={() => void onInviteAction(invite.email, 'extend')}
                  >
                    {t('gameShell.admin.inviteReissueSevenDays')}
                  </PixelButton>
                ) : null}
                {invite.status !== 'revoked' && (
                  <PixelButton
                    tone="red"
                    disabled={Boolean(busy)}
                    loading={busy === invite.email}
                    onClick={() => void onRevoke(invite.email)}
                  >
                    {t('gameShell.admin.inviteRevoke')}
                  </PixelButton>
                )}
                <InviteEmailStatus inviteId={invite._id} identity={campusIdentityArgs} />
              </article>
            ))}
          </div>
          {(invites.status === 'CanLoadMore' || invites.status === 'LoadingMore') && (
            <PixelButton
              tone="paper"
              loading={invites.status === 'LoadingMore'}
              disabled={invites.status === 'LoadingMore'}
              onClick={() => invites.loadMore(20)}
            >
              {t('gameShell.admin.sponsorLoadMore')}
            </PixelButton>
          )}
        </div>
      </div>
    </section>
  );
}
