import { useAction } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../convex/_generated/api';
import type { CampusIdentityArgs } from '../components/game-shell/campusIdentity';

type UserRow = FunctionReturnType<typeof api.campusAdminUsers.list>['items'][number];

export function UsersPage({ identity }: { identity: CampusIdentityArgs }) {
  const { t, i18n } = useTranslation();
  const list = useAction(api.campusAdminUsers.list);
  const get = useAction(api.campusAdminUsers.get);
  const [search, setSearch] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [rows, setRows] = useState<UserRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<UserRow | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const request = useRef(0);
  const detailRequest = useRef(0);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const detailHeading = useRef<HTMLHeadingElement | null>(null);

  async function load(next = false, query = activeSearch) {
    const version = ++request.current;
    ++detailRequest.current;
    setBusy(true);
    setError('');
    setDetail(null);
    setDetailLoading(false);
    setDetailError(false);
    if (!next) {
      setRows([]);
      setCursor(null);
      setActiveSearch(query);
    }
    try {
      const result = await list({
        ...identity,
        search: query || undefined,
        cursor: next ? (cursor ?? undefined) : undefined,
      });
      if (version !== request.current) return;
      setRows((previous) =>
        next
          ? [
              ...previous,
              ...result.items.filter((row) => !previous.some((existing) => existing.id === row.id)),
            ]
          : result.items,
      );
      setCursor(result.nextCursor);
    } catch (failure) {
      if (version === request.current)
        setError(
          String(failure).includes('CLERK_DIRECTORY_NOT_CONFIGURED')
            ? 'directoryMissing'
            : 'directoryFailed',
        );
    } finally {
      if (version === request.current) setBusy(false);
    }
  }
  useEffect(() => {
    void load(false, '');
    return () => {
      request.current += 1;
      detailRequest.current += 1;
    };
    // Identity changes remount the protected workspace; search is submitted explicitly.
  }, [identity.simulatedEmail, identity.tokenIdentifier]);
  async function open(userId: string, button: HTMLButtonElement) {
    const version = ++detailRequest.current;
    returnFocus.current = button;
    setDetail(null);
    setDetailLoading(true);
    setDetailError(false);
    try {
      const result = await get({ ...identity, userId });
      if (version === detailRequest.current) {
        setDetail(result);
        setDetailError(!result);
      }
    } catch {
      if (version === detailRequest.current) setDetailError(true);
    } finally {
      if (version === detailRequest.current) setDetailLoading(false);
    }
  }
  useEffect(() => {
    if (detail) detailHeading.current?.focus();
  }, [detail]);
  const date = (value: number | null) =>
    value ? new Date(value).toLocaleString(i18n.resolvedLanguage) : t('admin.never');
  const close = () => {
    ++detailRequest.current;
    setDetail(null);
    setDetailError(false);
    setDetailLoading(false);
    returnFocus.current?.focus();
  };
  return (
    <section className="admin-users">
      <form
        className="admin-toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          void load(false, search.trim());
        }}
      >
        <label className="admin-search">
          <span>{t('admin.search')}</span>
          <input
            type="search"
            value={search}
            maxLength={120}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <button type="submit" disabled={busy}>
          {t('admin.searchButton')}
        </button>
        <button type="button" disabled={busy} onClick={() => void load(false)}>
          {t('admin.refresh')}
        </button>
      </form>
      <p className="admin-help">
        {t('admin.clerkHint')}{' '}
        <a href="https://dashboard.clerk.com/" target="_blank" rel="noreferrer">
          {t('admin.clerk')}
        </a>
      </p>
      {error && (
        <div className="admin-notice" role="alert">
          <p>{t(`admin.${error}`)}</p>
          <button onClick={() => void load(false)}>{t('admin.retry')}</button>
        </div>
      )}
      {busy && rows.length === 0 && (
        <div className="admin-skeleton" role="status" aria-label={t('admin.loading')}>
          <span />
          <span />
          <span />
          <span />
        </div>
      )}
      {!busy && !error && rows.length === 0 && (
        <p className="admin-empty">{t(cursor ? 'admin.scanMore' : 'admin.noUsers')}</p>
      )}
      {rows.length > 0 && (
        <div className="admin-table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t('admin.name')}</th>
                <th>{t('admin.verification')}</th>
                <th>{t('admin.profile')}</th>
                <th>{t('admin.access')}</th>
                <th>{t('admin.created')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((user) => (
                <tr key={user.id}>
                  <td>
                    <button
                      className="admin-text-button"
                      onClick={(event) => void open(user.id, event.currentTarget)}
                    >
                      {user.nickname || user.name || t('admin.unnamed')}
                    </button>
                    <span className="admin-cell-secondary">{user.email}</span>
                  </td>
                  <td>
                    <span className={`admin-status ${user.verified ? 'is-positive' : ''}`}>
                      {t(user.verified ? 'admin.verified' : 'admin.unverified')}
                    </span>
                  </td>
                  <td>{t(user.profileComplete ? 'admin.complete' : 'admin.incomplete')}</td>
                  <td>{t(`admin.beta.${user.betaAccess}`, { defaultValue: user.betaAccess })}</td>
                  <td>{date(user.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {cursor && (
        <button className="admin-load-more" disabled={busy} onClick={() => void load(true)}>
          {busy ? t('admin.loading') : t('admin.next')}
        </button>
      )}
      {(detail || detailLoading || detailError) && (
        <section className="admin-detail" aria-label={t('admin.details')}>
          <div className="admin-detail-heading">
            <h2 ref={detailHeading} tabIndex={-1}>
              {t('admin.details')}
            </h2>
            <button onClick={close}>{t('admin.close')}</button>
          </div>
          {detailLoading ? (
            <p role="status">{t('admin.loading')}</p>
          ) : detailError ? (
            <p role="alert">{t('admin.directoryFailed')}</p>
          ) : (
            detail && (
              <dl>
                <dt>{t('admin.email')}</dt>
                <dd>{detail.email}</dd>
                <dt>{t('admin.name')}</dt>
                <dd>{detail.name || t('admin.unnamed')}</dd>
                <dt>{t('admin.profileName')}</dt>
                <dd>{detail.nickname || t('admin.incomplete')}</dd>
                <dt>{t('admin.verification')}</dt>
                <dd>{t(detail.verified ? 'admin.verified' : 'admin.unverified')}</dd>
                <dt>{t('admin.created')}</dt>
                <dd>{date(detail.createdAt)}</dd>
                <dt>{t('admin.lastSignIn')}</dt>
                <dd>{date(detail.lastSignInAt)}</dd>
                <dt>{t('admin.application')}</dt>
                <dd>
                  {detail.applicationStatus
                    ? t(`gameShell.admin.betaApplicationStatus.${detail.applicationStatus}`)
                    : t('admin.noApplication')}
                </dd>
                <dt>{t('admin.access')}</dt>
                <dd>{t(`admin.beta.${detail.betaAccess}`, { defaultValue: detail.betaAccess })}</dd>
              </dl>
            )
          )}
        </section>
      )}
    </section>
  );
}
