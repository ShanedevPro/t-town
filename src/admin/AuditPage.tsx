import { usePaginatedQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { api } from '../../convex/_generated/api';
import type { CampusIdentityArgs } from '../components/game-shell/campusIdentity';

export function AuditPage({ identity }: { identity: CampusIdentityArgs }) {
  const { t, i18n } = useTranslation();
  const logs = usePaginatedQuery(api.campusAdmin.listAuditLogPage, identity, {
    initialNumItems: 30,
  });
  if (logs.status === 'LoadingFirstPage') return <p role="status">{t('admin.loading')}</p>;
  if (!logs.results.length) return <p className="admin-empty">{t('admin.noAudit')}</p>;
  return (
    <section>
      <div className="admin-table-scroll">
        <table>
          <thead>
            <tr>
              {['time', 'actor', 'action', 'target', 'reason'].map((key) => (
                <th key={key}>{t(`admin.${key}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {logs.results.map((log) => (
              <tr key={log._id}>
                <td>{new Date(log.createdAt).toLocaleString(i18n.resolvedLanguage)}</td>
                <td>{log.adminEmail}</td>
                <td>{log.action}</td>
                <td>
                  <span>{log.targetTable}</span>
                  <span className="admin-cell-secondary">{log.targetId}</span>
                </td>
                <td>{log.reason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {logs.status !== 'Exhausted' && (
        <button
          className="admin-load-more"
          disabled={logs.status === 'LoadingMore'}
          onClick={() => logs.loadMore(30)}
        >
          {t('admin.next')}
        </button>
      )}
    </section>
  );
}
