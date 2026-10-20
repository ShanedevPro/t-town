import { useMutation, usePaginatedQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import type { EmailIssueStatus } from '../../shared/emailIssueReports';
import { getRegistrationUniversity } from '../../shared/registrationUniversities';
import type { CampusIdentityArgs } from '../components/game-shell/campusIdentity';

export function EmailIssuesPage({ identity }: { identity: CampusIdentityArgs }) {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState<EmailIssueStatus | 'all'>('pending');
  const { results, status, loadMore } = usePaginatedQuery(
    api.registrationEmailIssues.list,
    { ...identity, ...(filter === 'all' ? {} : { status: filter }) },
    { initialNumItems: 25 },
  );
  const review = useMutation(api.registrationEmailIssues.review);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(false);
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh';
  const groups = new Map<string, typeof results>();
  for (const report of results) {
    const key = `${report.universityId}:${report.domain}`;
    groups.set(key, [...(groups.get(key) ?? []), report]);
  }
  async function onReview(reportId: Id<'registrationEmailIssues'>, next: EmailIssueStatus) {
    if (busy) return;
    setBusy(reportId);
    setError(false);
    try {
      await review({ ...identity, reportId, status: next });
    } catch {
      setError(true);
    } finally {
      setBusy('');
    }
  }
  return (
    <section className="grid gap-4" data-testid="admin-email-issues">
      <p>{t('admin.emailIssues.reviewHint')}</p>
      <label className="grid gap-1 w-fit">
        {t('admin.emailIssues.filter')}
        <select
          value={filter}
          onChange={(event) => setFilter(event.target.value as typeof filter)}
          className="min-h-[44px] border p-2"
        >
          {(['all', 'pending', 'confirmed', 'dismissed'] as const).map((value) => (
            <option key={value} value={value}>
              {t(`admin.emailIssues.${value}`)}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{t('admin.emailIssues.failed')}</p>}
      {status === 'LoadingFirstPage' && <p role="status">{t('admin.loading')}</p>}
      {status !== 'LoadingFirstPage' && !results.length && <p>{t('admin.emailIssues.empty')}</p>}
      {[...groups].map(([key, reports]) => (
        <article key={key} className="grid gap-3 border border-[#d5c8ac] bg-[#fff9e6] p-4 min-w-0">
          <h2 className="text-lg font-bold break-words">
            {getRegistrationUniversity(reports[0].universityId)?.[locale] ??
              t('entry.emailIssue.schoolUnknown')}{' '}
            · @{reports[0].domain}
          </h2>
          <Link
            className="w-fit"
            to={`/admin/schools?domain=${encodeURIComponent(reports[0].domain)}`}
          >
            {t('admin.emailIssues.manageDomain')}
          </Link>
          {reports.map((report) => (
            <div key={report._id} className="grid gap-2 border-t border-[#d5c8ac] pt-3">
              <div className="flex flex-wrap gap-3 text-sm">
                <span>{t(`admin.emailIssues.${report.status}`)}</span>
                <time dateTime={new Date(report.createdAt).toISOString()}>
                  {new Date(report.createdAt).toLocaleString(locale)}
                </time>
              </div>
              {report.note && <p className="whitespace-pre-wrap break-words">{report.note}</p>}
              <div className="flex flex-wrap gap-2">
                {(['pending', 'confirmed', 'dismissed'] as const)
                  .filter((next) => next !== report.status)
                  .map((next) => (
                    <button
                      type="button"
                      key={next}
                      onClick={() => void onReview(report._id, next)}
                      disabled={Boolean(busy)}
                      className="min-h-[44px] border border-[#b6a388] px-3 bg-white"
                    >
                      {t(`admin.emailIssues.${next}`)}
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </article>
      ))}
      {status === 'CanLoadMore' && (
        <button type="button" className="min-h-[44px]" onClick={() => loadMore(25)}>
          {t('admin.next')}
        </button>
      )}
      {status === 'LoadingMore' && <p role="status">{t('admin.loading')}</p>}
    </section>
  );
}
