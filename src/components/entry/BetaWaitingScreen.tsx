import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  CaretRight,
  CheckCircle,
  DownloadSimple,
} from '@phosphor-icons/react';
import './beta-waiting.css';
import { toUserFacingError } from '../../userFacingErrors';
import type { ActivationWaitingReason } from '../../../convex/campus/entryState';
import { ActivationWaitingNotice } from './ActivationWaitingNotice';

const QR_PATH = 'assets/examples/project.svg';

export function BetaWaitingScreen({
  email,
  schoolName,
  onRedeem,
  onBack,
  onSwitchAccount,
  onDeleteAccount,
  invitationCodeRequired = true,
  activationWaitingReason,
  onRetry,
}: {
  email: string;
  schoolName: string;
  onRedeem: (code: string) => Promise<{ accepted: boolean; retryAfterMs?: number }>;
  onBack?: () => void;
  onSwitchAccount?: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
  invitationCodeRequired?: boolean;
  activationWaitingReason?: ActivationWaitingReason;
  onRetry?: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const en = (i18n.resolvedLanguage ?? 'en').startsWith('en');
  const c = (zh: string, enText: string) => (en ? enText : zh);
  const full = activationWaitingReason === 'capacity_full';
  const showCodeEntry = invitationCodeRequired && !full &&
    activationWaitingReason !== 'capacity_review_required';
  const qrUrl = `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${QR_PATH}`;

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [switchError, setSwitchError] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const actionBusy = busy || switchingAccount || deletingAccount;
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState('');
  const [retryDeadline, setRetryDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (retryDeadline === null) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= retryDeadline) {
        setRetryDeadline(null);
        setError('');
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [retryDeadline]);

  const rateLimited = retryDeadline !== null && now < retryDeadline;
  const retrySeconds =
    retryDeadline !== null && now < retryDeadline ? Math.ceil((retryDeadline - now) / 1000) : 0;

  async function handleRedeem(event: FormEvent) {
    event.preventDefault();
    const trimmed = code.trim();
    if (!trimmed || actionBusy || rateLimited) return;
    setBusy(true);
    setError('');
    try {
      const result = await onRedeem(trimmed);
      if (result.accepted) {
        setAccepted(true);
        setCode('');
        setRetryDeadline(null);
        return;
      }
      if (typeof result.retryAfterMs === 'number' && result.retryAfterMs > 0) {
        const deadline = Date.now() + result.retryAfterMs;
        setNow(Date.now());
        setRetryDeadline(deadline);
        setError(
          c('尝试次数过多，请稍后再试。', 'Too many attempts. Please wait a moment and try again.'),
        );
      } else {
        setError(
          c(
            '内测码不正确，请检查后重试。',
            'That beta code is incorrect. Please check and try again.',
          ),
        );
      }
    } catch (error) {
      setError(
        toUserFacingError(error, {
          language: i18n.resolvedLanguage,
          fallback: c(
            '暂时无法验证内测码，请稍后再试。',
            'Could not verify the code right now. Please try again later.',
          ),
        }).message,
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSwitchAccount() {
    if (!onSwitchAccount || actionBusy) return;
    setSwitchingAccount(true);
    setSwitchError('');
    try {
      await onSwitchAccount();
    } catch {
      setSwitchError(c('退出登录失败，请重试。', 'Could not sign out. Please try again.'));
    } finally {
      setSwitchingAccount(false);
    }
  }

  async function handleDeleteAccount() {
    if (!onDeleteAccount || actionBusy || !window.confirm(t('waitlist.deleteConfirm'))) return;
    setDeletingAccount(true);
    setDeleteError('');
    try {
      await onDeleteAccount();
    } catch {
      setDeleteError(t('gameShell.menu.deleteAccountFailed'));
    } finally {
      setDeletingAccount(false);
    }
  }

  return (
    <section className="bw-panel" data-testid="beta-waiting-screen">
      <header className="bw-header">
        {onBack && (
          <button
            type="button"
            className="bw-back"
            disabled={actionBusy}
            onClick={onBack}
            aria-label={c('返回', 'Go back')}
          >
            <ArrowLeft size={22} />
          </button>
        )}
        <img
          className="bw-envelope"
          src={`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}assets/entry/waiting/envelope-v1.webp`}
          alt=""
        />
        <p className="bw-status">
          <CheckCircle size={24} weight="fill" aria-hidden />
          {c('账号已注册', 'Account registered')}
        </p>
        <h1 className="bw-title">{full
          ? c('小镇名额暂时已满', 'T-Town is currently full')
          : showCodeEntry ? c('小镇之旅，即将开启', 'Your T-Town story awaits')
            : c('账号已注册，请稍候', 'Your account is registered')}</h1>
      </header>
      {showCodeEntry ? <div className="bw-columns">
        <div className="bw-qr">
          <img
            src={qrUrl}
            alt={c('T-Town 项目图标', "T-Town project icon")}
            width={200}
            height={200}
          />
          <p className="bw-qr-name">{c('T-Town 社区项目', 'T-Town community project')}</p>
          <a className="bw-download" href={qrUrl} download="t-town-project.svg">
            <DownloadSimple size={20} aria-hidden />
            {c('保存项目图标', 'Save project icon')}
          </a>
        </div>
        <div className="bw-body">
          <h2>{c('获取内测码', 'Get your beta code')}</h2>
          <p className="bw-instructions">
            {c(
              '请向你所使用服务的管理员获取邀请码。',
              'Ask the administrator of this self-hosted instance for an invitation code.',
            )}
          </p>
          {accepted ? (
            <p className="bw-success" role="status" data-testid="beta-code-accepted">
              {c(
                '内测码已生效，小镇之旅即将开启！',
                'Beta code accepted — your T-Town journey is about to begin!',
              )}
            </p>
          ) : (
            <form className="bw-form" onSubmit={(event) => void handleRedeem(event)}>
              <label className="bw-field">
                <span>{c('内测码', 'Beta code')}</span>
                <input
                  className="bw-input"
                  type="password"
                  value={code}
                  placeholder={c('请输入内测码', 'Enter your beta code')}
                  disabled={actionBusy || rateLimited}
                  autoComplete="off"
                  maxLength={128}
                  spellCheck={false}
                  aria-label={c('内测码', 'Beta code')}
                  data-testid="beta-code-input"
                  onChange={(event) => setCode(event.target.value)}
                />
              </label>
              {error && (
                <p className="bw-error" role="alert">
                  {error}
                  {rateLimited ? ` (${retrySeconds}s)` : ''}
                </p>
              )}
              <button
                type="submit"
                className="bw-primary"
                disabled={actionBusy || rateLimited || !code.trim()}
                data-testid="beta-code-submit"
              >
                {busy
                  ? c('验证中…', 'Verifying…')
                  : rateLimited
                    ? c(`请等待 ${retrySeconds} 秒`, `Wait ${retrySeconds}s`)
                    : c('解锁小镇', 'Unlock T-Town')}
                {!busy && !rateLimited && <ArrowRight size={22} weight="bold" aria-hidden />}
              </button>
            </form>
          )}
        </div>
      </div> : <div className="bw-body" data-testid="activation-waiting">
        <ActivationWaitingNotice message={full
          ? c('内测名额暂时已满。账号已注册，请等待更多名额开放。',
            'All beta places are allocated. Your account remains registered. Please wait for more places.')
          : c('暂时无法激活。账号已注册，请稍后重试。',
            'Activation is temporarily unavailable. Your account remains registered; please try again later.')}
          error={error} />
        {onRetry && <button type="button" className="bw-primary" disabled={actionBusy}
          onClick={() => {
            if (actionBusy) return;
            setBusy(true);
            void onRetry().catch(() => {
              setError(c('暂时无法查询，请稍后重试。', 'Could not check availability. Please try again later.'));
            }).finally(() => setBusy(false));
          }}>{busy ? c('查询中…', 'Checking…') : c('查看名额', 'Check availability')}</button>}
      </div>}
      <footer className="bw-footer">
        <p>
          <span>{schoolName}</span>
          {schoolName && ' · '}
          <span>{email}</span>
        </p>
        {onSwitchAccount && (
          <button type="button" disabled={actionBusy} onClick={() => void handleSwitchAccount()}>
            {switchingAccount ? c('退出登录中…', 'Signing out…') : c('切换账号', 'Switch account')}
            <CaretRight size={18} aria-hidden />
          </button>
        )}
        {onDeleteAccount && (
          <button type="button" disabled={actionBusy} onClick={() => void handleDeleteAccount()}>
            {deletingAccount ? t('gameShell.menu.deletingAccount') : t('waitlist.delete')}
          </button>
        )}
      </footer>
      {switchError && <p className="bw-error" role="alert">{switchError}</p>}
      {deleteError && <p className="bw-error" role="alert">{deleteError}</p>}
    </section>
  );
}
