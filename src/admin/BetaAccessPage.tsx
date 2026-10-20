import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from '../components/game-shell/campusIdentity';
import { INVITED_GUEST_AFFILIATION_ID, invitedGuestLabel } from '../../shared/schoolRegistry';

export function BetaAccessPage({ identity }: { identity: CampusIdentityArgs }) {
  const { i18n } = useTranslation();
  const en = (i18n.resolvedLanguage ?? 'en').startsWith('en');
  const c = (zh: string, english: string) => (en ? english : zh);
  const data = useQuery(api.betaAccess.adminSnapshot, identity);
  const registry = useQuery(api.schoolRegistry.publicSnapshot, {});
  const manageCode = useMutation(api.betaAccess.manageCode);
  const manageAccount = useMutation(api.betaAccess.manageAccount);
  const manageActivationLimit = useMutation(api.betaAccess.manageActivationLimit);
  const manageEmailInvitation = useMutation(api.betaAccess.manageEmailInvitation);
  const manageEntryPolicy = useMutation(api.betaAccess.manageEntryPolicy);
  const [codeRequirement, setCodeRequirement] = useState<boolean | null>(null);
  const [policyReason, setPolicyReason] = useState('');
  const [invitationEmail, setInvitationEmail] = useState('');
  const [invitationReason, setInvitationReason] = useState('');
  const [limit, setLimit] = useState('');
  const [historicalUsed, setHistoricalUsed] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('waiting');
  const [code, setCode] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<{
    id: Id<'townRegistrations'>;
    email: string;
    operation: 'grant' | 'revoke';
  } | null>(null);
  async function changeEntryPolicy() {
    if (!data) return;
    setBusy(true);
    setError('');
    try {
      await manageEntryPolicy({ ...identity,
        requireInvitationCode: codeRequirement ?? (data.entryPolicy?.requireInvitationCode ?? true),
        expectedRevision: (data.entryPolicy?.revision ?? 0), reason: policyReason });
      setCodeRequirement(null);
      setPolicyReason('');
    } catch (e) {
      setError(e instanceof Error ? e.message : c('保存失败，请重试。', 'Save failed. Please retry.'));
    } finally { setBusy(false); }
  }
  async function changeInvitation(status: 'allowed' | 'revoked') {
    if (!data) return;
    setBusy(true);
    setError('');
    const email = invitationEmail.trim().toLowerCase();
    const existing = data.emailInvitations.find(row => row.email === email);
    try {
      await manageEmailInvitation({ ...identity, email, status,
        expectedRevision: existing?.revision ?? 0, reason: invitationReason });
      setInvitationEmail('');
      setInvitationReason('');
    } catch (e) {
      setError(e instanceof Error ? e.message : c('保存失败，请重试。', 'Save failed. Please retry.'));
    } finally {
      setBusy(false);
    }
  }
  async function changeLimit() {
    if (!data) return;
    setBusy(true);
    setError('');
    try {
      await manageActivationLimit({
        ...identity,
        limit: Number(limit || data.capacity.limit),
        expectedRevision: data.capacity.revision,
        reason,
        ...(!data.capacity.initialized
          ? {
              expectedObservedUsed: data.capacity.used,
              ...(historicalUsed !== '' ? { historicalUsed: Number(historicalUsed) } : {}),
            }
          : {}),
      });
      setLimit('');
      setHistoricalUsed('');
      setReason('');
    } catch (e) {
      setError(
        e instanceof Error ? e.message : c('保存失败，请重试。', 'Save failed. Please retry.'),
      );
    } finally {
      setBusy(false);
    }
  }
  async function changeCode(enabled: boolean) {
    if (!data?.codes[0]) return;
    setBusy(true);
    setError('');
    try {
      await manageCode({
        ...identity,
        enabled,
        expectedRevision: data.codes[0].revision,
        reason,
        ...(code.trim() ? { code } : {}),
      });
      setCode('');
      setReason('');
    } catch (e) {
      setError(
        e instanceof Error ? e.message : c('保存失败，请重试。', 'Save failed. Please retry.'),
      );
    } finally {
      setBusy(false);
    }
  }
  async function changeAccount() {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await manageAccount({
        ...identity,
        registrationId: selected.id,
        operation: selected.operation,
        reason,
      });
      setSelected(null);
      setReason('');
    } catch (e) {
      setError(
        e instanceof Error ? e.message : c('保存失败，请重试。', 'Save failed. Please retry.'),
      );
    } finally {
      setBusy(false);
    }
  }
  if (!data) return <p role="status">{c('加载中…', 'Loading…')}</p>;
  const current = data.codes[0];
  const administratorLabel = (administrator: string) =>
    administrator.startsWith('qa:admin:')
      ? c('本地预览管理员', 'Local preview operator')
      : administrator;
  const schoolLabel = (id: string) => {
    if (id === INVITED_GUEST_AFFILIATION_ID) return invitedGuestLabel(en ? 'en' : 'zh');
    const school = registry?.schools.find((school) => school.schoolId === id);
    return school ? (en ? school.nameEn : school.nameZh) : id;
  };
  const statusLabel = (value: string) =>
    value === 'waiting'
      ? c('等待中', 'Waiting')
      : value === 'revoked'
        ? c('已撤销', 'Revoked')
        : c('已解锁', 'Unlocked');
  const accounts = data.accounts.filter(
    (row) =>
      (!status || row.accessStatus === status) &&
      `${row.verifiedEmail} ${row.homeUniversityId} ${schoolLabel(row.homeUniversityId)}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <div className="grid gap-6 beta-admin-page">
      {error && (
        <p role="alert" className="admin-empty">
          {error}
        </p>
      )}
      <section className="registry-card">
        <h2>{c('注册激活方式', 'Registration activation')}</h2>
        <label>
          <input type="checkbox"
            checked={codeRequirement ?? (data.entryPolicy?.requireInvitationCode ?? true)}
            onChange={e => setCodeRequirement(e.target.checked)} />
          {c('需要邀请码', 'Require invitation code')}
        </label>
        <p>{c('关闭后，符合条件且已验证的邮箱自动激活，仍受累计名额上限限制。此设置与内测码启用／停用相互独立，已有授权不变。',
          'When off, eligible verified accounts activate automatically within the lifetime cap. This is independent of code enable/disable and preserves existing grants.')}</p>
        <label>{c('审核原因（8–1000 个字符）', 'Review reason (8–1000 characters)')}
          <input maxLength={1000} value={policyReason} onChange={e => setPolicyReason(e.target.value)} />
        </label>
        <button disabled={busy || policyReason.trim().length < 8}
          onClick={() => void changeEntryPolicy()}>{c('保存激活方式', 'Save activation policy')}</button>
      </section>
      <section className="registry-card">
        <h2>{c('累计激活名额', 'Lifetime account activations')}</h2>
        <p>
          {c('累计成功激活', 'Cumulative successful activations')}: {data.capacity.used} /{' '}
          {data.capacity.limit}
        </p>
        <p>
          {c(
            '撤销、删除账号或更换内测码不会返还名额。调整上限不影响已有授权。',
            'Revocation, account deletion and code rotation do not refund slots. Limit changes preserve existing access.',
          )}
        </p>
        <label>
          {c('激活总上限', 'Total activation limit')}
          <input
            type="number"
            min={0}
            step={1}
            value={limit || String(data.capacity.limit)}
            onChange={(e) => setLimit(e.target.value)}
          />
        </label>
        {!data.capacity.initialized && (
          <p role="status">
            {c(
              '首次保存将根据保留的授权记录初始化累计用量。',
              'The first save initializes cumulative usage from preserved grant history.',
            )}
          </p>
        )}
        {data.capacity.ambiguousAccounts > 0 && (
          <label>
            {c(
              '历史记录需核实：请先核实已删除账号的激活情况，再填写累计激活总数。',
              'History needs review: verify deleted accounts before entering the reconciled lifetime total.',
            )}
            <input
              type="number"
              min={data.capacity.used}
              step={1}
              value={historicalUsed}
              onChange={(e) => setHistoricalUsed(e.target.value)}
            />
          </label>
        )}
        <label>
          {c('审核原因（至少 8 个字符）', 'Review reason (at least 8 characters)')}
          <input value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <button
          disabled={
            busy ||
            reason.trim().length < 8 ||
            (data.capacity.ambiguousAccounts > 0 && historicalUsed === '')
          }
          onClick={() => void changeLimit()}
        >
          {c('保存激活上限', 'Save activation limit')}
        </button>
      </section>
      <section className="registry-card">
        <h2>{c('内测码管理', 'Beta code management')}</h2>
        <p>
          {c(
            '仅在「需要邀请码」开启时用于激活。停用内测码不等于关闭邀请码要求，停用或更换不会取消已有授权。',
            'Used for activation only when Require invitation code is on. Disabling a code does not turn off that requirement. Disabling or rotating preserves existing grants.',
          )}
        </p>
        <p>
          {current
            ? `${c('状态', 'Status')}: ${current.enabled ? c('已启用', 'Enabled') : c('已停用', 'Disabled')} · ${c('版本', 'Revision')} ${current.revision}`
            : c('尚未配置', 'Not configured')}
        </p>
        <label>
          {c('新内测码（留空保留原码）', 'New code (leave blank to keep current code)')}
          <input
            type="password"
            autoComplete="off"
            maxLength={128}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <label>
          {c('审核原因（至少 8 个字符）', 'Review reason (at least 8 characters)')}
          <input value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div className="registry-row-actions">
          <button
            disabled={busy || reason.trim().length < 8 || !current}
            onClick={() => void changeCode(true)}
          >
            {c('启用／保存', 'Enable / save')}
          </button>
          <button
            disabled={busy || reason.trim().length < 8 || !current}
            onClick={() => void changeCode(false)}
          >
            {c('停用', 'Disable')}
          </button>
        </div>
      </section>
      <section className="registry-card">
        <h2>{c('个人邮箱邀请', 'Personal email invitations')}</h2>
        <p>{c(
          '仅允许指定的完整邮箱注册，不开放整个域名。仍需真实邮箱验证和角色创建，激活受累计名额上限限制；不会授予学校或管理员身份。撤销后立即阻止访问，不返还累计名额。',
          'Invite one exact email, never its domain. Email verification and character setup remain required; activation uses a lifetime slot. Invitations confer no school or admin status. Revocation blocks access without refunding a slot.',
        )}</p>
        <label>{c('完整邮箱地址', 'Complete email address')}
          <input type="email" autoComplete="off" value={invitationEmail}
            onChange={e => setInvitationEmail(e.target.value)} />
        </label>
        <label>{c('审核原因（8–1000 个字符）', 'Review reason (8–1000 characters)')}
          <input maxLength={1000} value={invitationReason}
            onChange={e => setInvitationReason(e.target.value)} />
        </label>
        <div className="registry-row-actions">
          <button disabled={busy || !invitationEmail.trim() || invitationReason.trim().length < 8}
            onClick={() => void changeInvitation('allowed')}>
            {c('允许此邮箱', 'Allow this email')}
          </button>
          <button disabled={busy || invitationReason.trim().length < 8 ||
            !data.emailInvitations.some(row => row.email === invitationEmail.trim().toLowerCase() && row.status === 'allowed')}
            onClick={() => void changeInvitation('revoked')}>
            {c('撤销邀请', 'Revoke invitation')}
          </button>
        </div>
        {data.emailInvitations.length === 0 ? <p>{c('暂无个人邮箱邀请。', 'No personal email invitations.')}</p> : (
          <div className="admin-table-scroll"><table>
            <thead><tr><th>{c('邮箱', 'Email')}</th><th>{c('状态', 'Status')}</th>
              <th>{c('版本', 'Revision')}</th><th>{c('操作', 'Actions')}</th></tr></thead>
            <tbody>{data.emailInvitations.map(row => <tr key={row._id}>
              <td>{row.email}</td>
              <td>{row.status === 'allowed' ? c('允许注册', 'Allowed') : c('已撤销', 'Revoked')}</td>
              <td>{row.revision}</td>
              <td><button disabled={busy} onClick={() => {
                setInvitationEmail(row.email); setInvitationReason('');
              }}>{c('审核／修改', 'Review / change')}</button></td>
            </tr>)}</tbody>
          </table></div>
        )}
      </section>
      <section className="registry-card">
        <h2>{c('账号访问', 'Account access')}</h2>
        <div className="admin-toolbar">
          <label>
            {c('搜索邮箱或学校', 'Search email or school')}
            <input value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label>
            {c('状态', 'Status')}
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{c('全部', 'All')}</option>
              <option value="waiting">{c('等待中', 'Waiting')}</option>
              <option value="unlocked">{c('已解锁', 'Unlocked')}</option>
              <option value="revoked">{c('已撤销', 'Revoked')}</option>
            </select>
          </label>
        </div>
        {accounts.length === 0 ? (
          <p>{c('暂无匹配账号。', 'No matching accounts.')}</p>
        ) : (
          <div className="admin-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{c('邮箱', 'Email')}</th>
                  <th>{c('学校', 'School')}</th>
                  <th>{c('状态', 'Status')}</th>
                  <th>{c('操作', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((row) => (
                  <tr key={row._id}>
                    <td>{row.verifiedEmail}</td>
                    <td>{schoolLabel(row.homeUniversityId)}</td>
                    <td>
                      {statusLabel(row.accessStatus)}
                      {row.codeGrant
                        ? ` · ${row.codeGrant.source === 'automatic' ? c('自动激活', 'Automatic activation')
                          : row.codeGrant.source === 'manual' ? c('手动授权', 'Manual grant') : c('内测码', 'Beta code')}`
                        : ''}
                    </td>
                    <td>
                      {row.accessStatus === 'waiting' && (
                        <button
                          onClick={() => {
                            setSelected({
                              id: row._id,
                              email: row.verifiedEmail,
                              operation: 'grant',
                            });
                            setReason('');
                          }}
                        >
                          {c('手动授权', 'Grant access')}
                        </button>
                      )}
                      {row.accessStatus !== 'revoked' && (
                        <button
                          onClick={() => {
                            setSelected({
                              id: row._id,
                              email: row.verifiedEmail,
                              operation: 'revoke',
                            });
                            setReason('');
                          }}
                        >
                          {c('撤销访问', 'Revoke access')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {selected && (
          <div className="admin-empty">
            <p>
              {selected.operation === 'grant' ? c('授权', 'Grant') : c('撤销', 'Revoke')}:{' '}
              {selected.email}
            </p>
            <label>
              {c('原因', 'Reason')}
              <input value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <button
              disabled={busy || reason.trim().length < 8}
              onClick={() => void changeAccount()}
            >
              {c('确认', 'Confirm')}
            </button>
            <button disabled={busy} onClick={() => setSelected(null)}>
              {c('取消', 'Cancel')}
            </button>
          </div>
        )}
      </section>
      <section className="registry-card">
        <h2>{c('访问审核记录', 'Access audit history')}</h2>
        {data.audit.map((row) => (
          <details key={row._id}>
            <summary>
              {new Date(row.at).toLocaleString()} · {row.action} ·{' '}
              {administratorLabel(row.administrator)}
            </summary>
            <p>{row.reason}</p>
            <pre>
              {row.before ?? ''}
              {' → '}
              {row.after ?? ''}
            </pre>
          </details>
        ))}
      </section>
    </div>
  );
}
