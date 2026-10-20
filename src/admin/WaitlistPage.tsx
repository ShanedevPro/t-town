import { useMutation, usePaginatedQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../convex/_generated/api';
import type { CampusIdentityArgs } from '../components/game-shell/campusIdentity';

type Row = FunctionReturnType<typeof api.campusWaitlist.listForAdmin>['page'][number];
export function WaitlistAdminPage({ identity }: { identity: CampusIdentityArgs }) {
  const { t } = useTranslation();
  const [school, setSchool] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [status, setStatus] = useState<'' | 'requested' | 'waitlisted' | 'withdrawn' | 'completed'>(
    '',
  );
  const [verification, setVerification] = useState<'' | 'pending' | 'recognized' | 'verified'>('');
  const {
    results,
    status: paginationStatus,
    loadMore,
  } = usePaginatedQuery(
    api.campusWaitlist.listForAdmin,
    {
      ...identity,
      schoolName: schoolName || undefined,
      status: status || undefined,
      schoolVerification: verification || undefined,
    },
    { initialNumItems: 25 },
  );
  return (
    <section className="grid gap-4">
      <p>{t('waitlist.adminHint')}</p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setSchoolName(school.trim());
        }}
      >
        <label>
          {t('waitlist.schoolFilter')}
          <input maxLength={100} value={school} onChange={(e) => setSchool(e.target.value)} />
        </label>
        <label>
          {t('waitlist.status')}
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="">{t('waitlist.all')}</option>
            {['waitlisted', 'withdrawn', 'requested', 'completed'].map((key) => (
              <option key={key} value={key}>
                {t(`waitlist.${key}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('waitlist.verification')}
          <select
            value={verification}
            onChange={(e) => setVerification(e.target.value as typeof verification)}
          >
            <option value="">{t('waitlist.all')}</option>
            {['pending', 'recognized', 'verified'].map((key) => (
              <option key={key} value={key}>
                {t(`waitlist.${key}`)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">{t('waitlist.filter')}</button>
      </form>
      {paginationStatus === 'LoadingFirstPage' ? (
        <p role="status">{t('waitlist.loading')}</p>
      ) : (
        !results.length && <p>{t('waitlist.empty')}</p>
      )}
      {results.map((row) => (
        <ReviewRow key={`${row._id}:${row.updatedAt}`} row={row} identity={identity} />
      ))}
      {paginationStatus !== 'Exhausted' && (
        <button disabled={paginationStatus !== 'CanLoadMore'} onClick={() => loadMore(25)}>
          {t('waitlist.more')}
        </button>
      )}
    </section>
  );
}
function ReviewRow({ row, identity }: { row: Row; identity: CampusIdentityArgs }) {
  const { t } = useTranslation();
  const review = useMutation(api.campusWaitlist.reviewSchool);
  const [school, setSchool] = useState(row.schoolName || '');
  const [note, setNote] = useState(row.internalNote || '');
  const [verified, setVerified] = useState(row.schoolVerification === 'verified');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return (
    <details className="rounded border border-stone-300 p-4">
      <summary className="cursor-pointer break-all font-bold">
        {row.verifiedEmail} · {row.schoolName || row.homeUniversityId} ·{' '}
        {t(`waitlist.${row.status}`)} · {t(`waitlist.${row.schoolVerification || 'pending'}`)}
      </summary>
      <div className="mt-4 grid gap-3">
        <dl className="grid gap-2 text-sm">
          <dt>{t('waitlist.features')}</dt>
          <dd>
            {row.featureInterests?.length
              ? row.featureInterests.map((key) => t(`entry.betaFeatures.${key}`)).join(' / ')
              : t('waitlist.missing')}
            {row.featureInterestOther ? ` — ${row.featureInterestOther}` : ''}
          </dd>
          <dt>{t('waitlist.motivation')}</dt>
          <dd className="whitespace-pre-wrap">{row.motivation || t('waitlist.missing')}</dd>
          <dt>{t('waitlist.wechat')}</dt>
          <dd>{row.wechatId || t('waitlist.missing')}</dd>
          <dt>{t('entry.betaApplicationDiscoverySource')}</dt>
          <dd>
            {row.discoverySource
              ? t(`entry.betaDiscoverySources.${row.discoverySource}`)
              : t('waitlist.missing')}
            {row.discoverySourceOther ? ` — ${row.discoverySourceOther}` : ''}
          </dd>
        </dl>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            setMessage('');
            void review({
              ...identity,
              requestId: row._id,
              schoolName: school,
              schoolVerification: verified ? 'verified' : 'pending',
              internalNote: note,
            })
              .then(() => setMessage(t('waitlist.updated')))
              .catch(() => setMessage(t('waitlist.failed')))
              .finally(() => setBusy(false));
          }}
        >
          <label>
            {t('waitlist.schoolFilter')}
            <input
              required
              maxLength={100}
              value={school}
              onChange={(e) => setSchool(e.target.value)}
              readOnly={row.schoolVerification === 'recognized' || row.status === 'withdrawn'}
            />
          </label>
          {row.schoolVerification !== 'recognized' && (
            <label>
              <input
                type="checkbox"
                checked={verified}
                disabled={row.status === 'withdrawn'}
                onChange={(e) => setVerified(e.target.checked)}
              />{' '}
              {t('waitlist.verified')}
            </label>
          )}
          <label>
            {t('waitlist.note')}
            <textarea
              maxLength={500}
              disabled={row.status === 'withdrawn'}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <button disabled={busy || row.status === 'withdrawn'} type="submit">
            {t('waitlist.review')}
          </button>
          <p role="status">{message}</p>
        </form>
      </div>
    </details>
  );
}
