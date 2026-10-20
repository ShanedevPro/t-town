import { GameFeedbackPage } from './GameFeedbackPage';
import { SignIn, useClerk, useUser } from '@clerk/clerk-react';
import { useConvexAuth, useQuery } from 'convex/react';
import { useState, type ReactNode } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ToastContainer } from 'react-toastify';
import { api } from '../../convex/_generated/api';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { AdminTools } from '../components/game-shell/AdminPanel';
import { BlackboardAdminSection } from '../components/game-shell/BlackboardAdminSection';
import type { CampusIdentityArgs } from '../components/game-shell/campusIdentity';
import { isSimulatedAuthEnabled } from '../simulatedAuth';
import { UsersPage } from './UsersPage';
import { AuditPage } from './AuditPage';
import './admin.css';
import { EmailIssuesPage } from './EmailIssuesPage';
import { BetaAccessPage } from './BetaAccessPage';
import { SchoolRegistryPage } from './SchoolRegistryPage';

const pages = [
  'beta-access',
  'email-issues',
  'schools',
  'game-feedback',
  'users',
  'moderation',
  'sponsors',
  'operations',
  'audit',
] as const;
type PageName = (typeof pages)[number];

export default function AdminApp() {
  const { t } = useTranslation();
  const location = useLocation();
  return (
    <div className="admin-workspace">
      <ErrorBoundary
        resetKey={location.pathname}
        fallback={({ reset }) => (
          <AdminState title={t('admin.unavailable')}>
            <p>{t('admin.unavailableBody')}</p>
            <button onClick={reset}>{t('admin.retry')}</button>
          </AdminState>
        )}
      >
        {!import.meta.env.VITE_CONVEX_URL ? (
          <AdminState title={t('admin.unavailable')}>
            <p>{t('admin.configured')}</p>
          </AdminState>
        ) : import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ? (
          <ClerkAdminGate />
        ) : isSimulatedAuthEnabled() ? (
          <AdminGate
            identity={{
              simulatedEmail: import.meta.env.VITE_TTOWN_QA_EMAIL,
              tokenIdentifier: import.meta.env.VITE_TTOWN_QA_TOKEN_IDENTIFIER,
            }}
            account={import.meta.env.VITE_TTOWN_QA_EMAIL ?? ''}
          />
        ) : (
          <AdminState title={t('admin.unavailable')}>
            <p>{t('admin.configured')}</p>
          </AdminState>
        )}
      </ErrorBoundary>
      <ToastContainer position="bottom-right" theme="light" />
    </div>
  );
}

function ClerkAdminGate() {
  const { t } = useTranslation();
  const { isLoaded, isSignedIn, user } = useUser();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const clerk = useClerk();
  if (!isLoaded || isLoading) return <AdminState title={t('admin.loading')} />;
  if (!isSignedIn)
    return (
      <AdminState title={t('admin.signedOut')}>
        <SignIn routing="hash" forceRedirectUrl={`${window.location.origin}/ai-town/admin`} />
      </AdminState>
    );
  if (!isAuthenticated)
    return (
      <AdminState title={t('admin.denied')}>
        <p>{t('admin.deniedBody')}</p>
        <button onClick={() => void clerk.signOut()}>{t('admin.signOut')}</button>
      </AdminState>
    );
  return (
    <AdminGate
      identity={{}}
      account={user.primaryEmailAddress?.emailAddress ?? ''}
      signOut={() => void clerk.signOut()}
    />
  );
}

function AdminGate({
  identity,
  account,
  signOut,
}: {
  identity: CampusIdentityArgs;
  account: string;
  signOut?: () => void;
}) {
  const { t } = useTranslation();
  const status = useQuery(api.campusAdmin.getAdminStatus, identity);
  if (status === undefined) return <AdminState title={t('admin.loading')} />;
  if (!status.isAdmin)
    return (
      <AdminState title={t('admin.denied')}>
        <p>{t('admin.deniedBody')}</p>
        {signOut && <button onClick={signOut}>{t('admin.signOut')}</button>}
      </AdminState>
    );
  return (
    <AdminLayout
      key={`${status.universityId}:${account}`}
      identity={identity}
      account={account}
      signOut={signOut}
    />
  );
}

function AdminLayout({
  identity,
  account,
  signOut,
}: {
  identity: CampusIdentityArgs;
  account: string;
  signOut?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const current = location.pathname.split('/').filter(Boolean)[1] as PageName;
  const page = pages.includes(current) ? current : 'beta-access';
  return (
    <div className="admin-layout" data-testid="admin-dashboard">
      <a className="admin-skip" href="#admin-content">
        {t(`admin.nav.${page}`)}
      </a>
      <aside className={`admin-sidebar ${menuOpen ? 'is-open' : ''}`}>
        <a className="admin-brand" href="/ai-town/">
          T-Town<span>{t('admin.title')}</span>
        </a>
        <button
          className="admin-mobile-toggle"
          aria-expanded={menuOpen}
          aria-controls="admin-navigation"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {t('admin.menu')}
        </button>
        <nav id="admin-navigation" aria-label={t('admin.menu')}>
          {pages.map((name) => (
            <NavLink key={name} to={`/admin/${name}`} onClick={() => setMenuOpen(false)}>
              <NavigationIcon name={name} />
              <span>{t(`admin.nav.${name}`)}</span>
            </NavLink>
          ))}
        </nav>
        <div className="admin-account">
          <strong>T-Town</strong>
          <span>{account}</span>
          {signOut && <button onClick={signOut}>{t('admin.signOut')}</button>}
        </div>
      </aside>
      <main id="admin-content" className="admin-main" tabIndex={-1}>
        <header className="admin-header">
          <div>
            <h1>{t(`admin.nav.${page}`)}</h1>
            <p>{t(`admin.descriptions.${page}`)}</p>
          </div>
          <div className="admin-header-actions">
            <select
              aria-label={t('admin.language')}
              value={i18n.resolvedLanguage?.startsWith('zh') ? 'zh' : 'en'}
              onChange={(event) => void i18n.changeLanguage(event.target.value)}
            >
              <option value="zh">中文</option>
              <option value="en">English</option>
            </select>
            <a href="/ai-town/">{t('admin.back')}</a>
          </div>
        </header>
        <ErrorBoundary
          resetKey={location.pathname}
          fallback={({ reset }) => (
            <div className="admin-empty" role="alert">
              <h2>{t('admin.unavailable')}</h2>
              <p>{t('admin.unavailableBody')}</p>
              <button onClick={reset}>{t('admin.retry')}</button>
            </div>
          )}
        >
          <div className="admin-content">
            <Routes>
              <Route path="beta-access" element={<BetaAccessPage identity={identity} />} />
              <Route index element={<Navigate to="beta-access" replace />} />
              <Route
                path="applications"
                element={<Navigate to="/admin/beta-access" replace />}
              />
              <Route path="waitlist" element={<Navigate to="/admin/beta-access" replace />} />
              <Route path="email-issues" element={<EmailIssuesPage identity={identity} />} />
              <Route path="schools" element={<SchoolRegistryPage identity={identity} />} />
              <Route path="game-feedback" element={<GameFeedbackPage identity={identity} />} />
              <Route path="users" element={<UsersPage identity={identity} />} />
              <Route
                path="invitations"
                element={<Navigate to="/admin/beta-access" replace />}
              />
              <Route
                path="moderation"
                element={<AdminTools section="moderation" campusIdentityArgs={identity} />}
              />
              <Route
                path="sponsors"
                element={<BlackboardAdminSection campusIdentityArgs={identity} />}
              />
              <Route
                path="operations"
                element={<AdminTools section="operations" campusIdentityArgs={identity} />}
              />
              <Route path="audit" element={<AuditPage identity={identity} />} />
              <Route path="*" element={<Navigate to="/admin/beta-access" replace />} />
            </Routes>
          </div>
        </ErrorBoundary>
      </main>
    </div>
  );
}

function AdminState({ title, children }: { title: string; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <main className="admin-state">
      <a className="admin-brand" href="/ai-town/">
        T-Town
      </a>
      <h1>{title}</h1>
      {children}
      <a href="/ai-town/">{t('admin.back')}</a>
    </main>
  );
}

function NavigationIcon({ name }: { name: PageName }) {
  const paths: Record<string, string> = {
    'beta-access': 'M8 10V7a4 4 0 0 1 8 0v3 M6 10h12v11H6z M12 14v3',
    'game-feedback': 'M4 4h16v12H9l-5 4V4z M8 8h8 M8 12h5',
    'email-issues': 'M3 5h18v14H3z M3 6l9 7 9-7 M12 10v4 M12 16v1',
    schools: 'M3 21h18 M5 21V8l7-5 7 5v13 M9 11h1 M14 11h1 M9 15h1 M14 15h1 M10 21v-3h4v3',
    waitlist: 'M3 5h18v14H3z M3 6l9 7 9-7',
    applications: 'M9 4h6v4H9z M9 6H6v14h12V6h-3 M9 12h6 M9 16h4',
    users:
      'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
    invitations: 'M3 5h18v14H3z M3 6l9 7 9-7',
    moderation: 'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M8 12l3 3 5-6',
    sponsors: 'M3 11l18-6v14L3 13z M7 14l2 7h4l-3-8',
    operations: 'M3 12h4l3-8 4 16 3-8h4',
    audit: 'M5 3h14v18H5z M9 7h6 M9 12h6 M9 17h4',
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
