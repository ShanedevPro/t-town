import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from '../components/game-shell/campusIdentity';

export function InviteEmailStatus({
  inviteId,
  identity,
}: {
  inviteId: Id<'campusBetaInvites'>;
  identity: CampusIdentityArgs;
}) {
  const { t } = useTranslation();
  const state = useQuery(api.campusInviteEmails.getForInvite, { inviteId, ...identity });
  const retry = useMutation(api.campusInviteEmails.retry);
  const resolve = useMutation(api.campusInviteEmails.resolveUncertain);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [evidence, setEvidence] = useState('');
  const [outcome, setOutcome] = useState<'accepted' | 'not_accepted'>('not_accepted');
  async function act(review: boolean) {
    if (!state?.delivery || busy) return;
    setBusy(true);
    setError(false);
    try {
      if (review) await resolve({ ...identity, deliveryId: state.delivery.id, evidence, outcome });
      else await retry({ ...identity, deliveryId: state.delivery.id });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  if (!state) return null;
  const delivery = state.delivery;
  return (
    <div className="admin-email-status" data-testid="admin-invite-email">
      {!state.enabled && <p>{t('admin.paused')}</p>}
      {!delivery ? (
        <p>{t(state.automatic ? 'admin.deliveryHistoryExpired' : 'admin.manual')}</p>
      ) : (
        <>
          <div className="admin-email-heading">
            <strong>{t('admin.emailTitle')}</strong>
            <span className={`admin-status ${delivery.status === 'accepted' ? 'is-positive' : ''}`}>
              {t(`admin.mail.${delivery.status}`)}
            </span>
            <span>{t('admin.attempts', { count: delivery.attempts })}</span>
          </div>
          {['accepted', 'failed', 'uncertain'].includes(delivery.status) && (
            <p>{t(`admin.${delivery.status}Hint`)}</p>
          )}
          {delivery.errorCode && (
            <p>
              {t(`admin.mailError.${delivery.errorCode}`, {
                defaultValue: t('admin.emailActionFailed'),
              })}
            </p>
          )}
          {delivery.providerEnvId && (
            <p>
              {t('admin.receipt')}: <code>{delivery.providerEnvId}</code>
            </p>
          )}
          {delivery.status === 'failed' && (
            <button disabled={busy || !state.enabled} onClick={() => void act(false)}>
              {t('admin.retryMail')}
            </button>
          )}
          {delivery.status === 'uncertain' && (
            <form
              className="admin-email-review"
              onSubmit={(event) => {
                event.preventDefault();
                void act(true);
              }}
            >
              <label>
                {t('admin.evidence')}
                <textarea
                  value={evidence}
                  onChange={(event) => setEvidence(event.target.value)}
                  minLength={10}
                  maxLength={500}
                  required
                />
              </label>
              <select
                aria-label={t('admin.saveOutcome')}
                value={outcome}
                onChange={(event) => setOutcome(event.target.value as typeof outcome)}
              >
                <option value="not_accepted">{t('admin.confirmedNotAccepted')}</option>
                <option value="accepted">{t('admin.confirmedAccepted')}</option>
              </select>
              <button disabled={busy || evidence.trim().length < 10}>
                {t('admin.saveOutcome')}
              </button>
            </form>
          )}
        </>
      )}
      {error && <p role="alert">{t('admin.emailActionFailed')}</p>}
    </div>
  );
}
