import type { Doc, Id } from '../../convex/_generated/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { api } from '../../convex/_generated/api';
import type { CampusIdentityArgs } from '../components/game-shell/campusIdentity';

const registryApi = api.schoolRegistry;

type AssociationStatus = 'direct' | 'ambiguous';
type DomainStatus = 'pending' | 'approved' | 'suspended';

type EvidenceItem = Doc<'schoolEmailDomains'>['evidence'][number];

type DomainRecord = {
  _id: Id<'schoolEmailDomains'>;
  domain: string;
  schoolId?: string;
  audience: string[];
  researchStatus: string;
  evidenceStrength: string;
  evidence: EvidenceItem[];
  associationStatus: AssociationStatus;
  status: DomainStatus;
  revision: number;
  notes?: string;
};

type SchoolRecord = {
  schoolId: string;
  nameZh: string;
  nameEn: string;
  aliases: string[];
  registrationEnabled: boolean;
  revision: number;
};

type AuditRecord = {
  _id: string;
  entityKey: string;
  administrator: string;
  at: number;
  reason: string;
  before?: string;
  after: string;
};

type RegistryData = {
  schools: SchoolRecord[];
  domains: DomainRecord[];
  audit: AuditRecord[];
};

type Draft = {
  domain: string;
  schoolId: string;
  audience: string;
  researchStatus: string;
  evidenceStrength: string;
  associationStatus: AssociationStatus;
  status: DomainStatus;
  evidence: EvidenceItem[];
  notes: string;
  reason: string;
};

const statusTone: Record<DomainStatus, string> = {
  approved: 'green',
  pending: 'amber',
  suspended: 'red',
};

function safeHref(url: string): string | undefined {
  return /^https?:\/\//i.test(url.trim()) ? url.trim() : undefined;
}

function isConflict(error: unknown): boolean {
  return /revision|conflict|stale|outdated/i.test(String((error as Error)?.message ?? error));
}

function emptyDraft(presetStatus?: DomainStatus): Draft {
  return {
    domain: '',
    schoolId: '',
    audience: '',
    researchStatus: '',
    evidenceStrength: '',
    associationStatus: 'direct',
    status: presetStatus ?? 'pending',
    evidence: [{ url: '', title: '', checkedDate: '', excerpt: '' }],
    notes: '',
    reason: '',
  };
}

function draftFrom(record: DomainRecord, presetStatus?: DomainStatus): Draft {
  return {
    domain: record.domain,
    schoolId: record.schoolId ?? '',
    audience: record.audience.join(', '),
    researchStatus: record.researchStatus,
    evidenceStrength: record.evidenceStrength,
    associationStatus: record.associationStatus,
    status: presetStatus ?? record.status,
    evidence: record.evidence.map((item) => ({ ...item, checkedDate: item.checkedDate ?? '' })),
    notes: record.notes ?? '',
    reason: '',
  };
}

export function SchoolRegistryPage({ identity }: { identity: CampusIdentityArgs }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh';
  const [searchParams] = useSearchParams();
  const data = useQuery(registryApi.adminList, identity) as RegistryData | undefined;
  const editDomain = useMutation(registryApi.editDomain);
  const editSchool = useMutation(registryApi.editSchool);

  const [search, setSearch] = useState(searchParams.get('domain') ?? '');
  const [statusFilter, setStatusFilter] = useState<DomainStatus | 'all'>('all');
  const [editor, setEditor] = useState<{ record?: DomainRecord; draft: Draft } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const editingKey = editor ? (editor.record?._id ?? 'new') : null;
  useEffect(() => {
    if (!editingKey) return;
    editorRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    editorRef.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [editingKey]);
  const [busy, setBusy] = useState('');
  const [formError, setFormError] = useState('');
  const [schoolReasons, setSchoolReasons] = useState<Record<string, string>>({});
  const [schoolError, setSchoolError] = useState<Record<string, string>>({});

  if (data === undefined) return <p role="status">{t('admin.loading')}</p>;

  const schoolName = (school?: SchoolRecord) => {
    if (!school) return '';
    return locale === 'en' ? school.nameEn || school.nameZh : school.nameZh || school.nameEn;
  };
  const schoolById = (id?: string) => data.schools.find((school) => school.schoolId === id);

  const query = search.trim().toLowerCase();
  const matchesSearch = (record: DomainRecord) => {
    if (!query) return true;
    const school = schoolById(record.schoolId);
    return [
      record.domain,
      record.schoolId ?? '',
      school?.nameZh ?? '',
      school?.nameEn ?? '',
      ...(school?.aliases ?? []),
    ]
      .join('\n')
      .toLowerCase()
      .includes(query);
  };
  const domains = data.domains.filter(
    (record) => (statusFilter === 'all' || record.status === statusFilter) && matchesSearch(record),
  );
  const schools = data.schools.filter((school) => {
    if (!query) return true;
    return [school.schoolId, school.nameZh, school.nameEn, ...school.aliases]
      .join('\n')
      .toLowerCase()
      .includes(query);
  });

  function openNew(presetStatus?: DomainStatus) {
    setFormError('');
    setEditor({ draft: emptyDraft(presetStatus) });
  }

  function openEdit(record: DomainRecord, presetStatus?: DomainStatus) {
    setFormError('');
    setEditor({ record, draft: draftFrom(record, presetStatus) });
  }

  function updateDraft(patch: Partial<Draft>) {
    setEditor((current) =>
      current ? { ...current, draft: { ...current.draft, ...patch } } : current,
    );
  }

  function updateEvidence(index: number, patch: Partial<EvidenceItem>) {
    setEditor((current) => {
      if (!current) return current;
      const evidence = current.draft.evidence.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      );
      return { ...current, draft: { ...current.draft, evidence } };
    });
  }

  async function saveDraft() {
    if (!editor || busy) return;
    const { record, draft } = editor;
    const reason = draft.reason.trim();
    if (!reason) {
      setFormError(t('admin.schoolRegistry.reasonRequired'));
      return;
    }
    const evidence = draft.evidence
      .filter((item) => item.url.trim() && safeHref(item.url))
      .map(({ checkedDate, ...rest }) => ({
        ...rest,
        url: rest.url.trim(),
        title: rest.title.trim(),
        excerpt: rest.excerpt.trim(),
        ...(checkedDate ? { checkedDate } : {}),
      }));
    setBusy('domain');
    setFormError('');
    try {
      await editDomain({
        ...identity,
        ...(record ? { id: record._id, expectedRevision: record.revision } : {}),
        domain: draft.domain.trim().toLowerCase(),
        ...(draft.schoolId ? { schoolId: draft.schoolId } : {}),
        audience: draft.audience
          .split(/[,，\s]+/)
          .map((value) => value.trim())
          .filter(Boolean),
        researchStatus: draft.researchStatus.trim(),
        evidenceStrength: draft.evidenceStrength.trim(),
        evidence,
        associationStatus: draft.associationStatus,
        status: draft.status,
        reason,
        ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
      });
      setEditor(null);
    } catch (error) {
      setFormError(
        isConflict(error) ? t('admin.schoolRegistry.conflict') : t('admin.schoolRegistry.failed'),
      );
    } finally {
      setBusy('');
    }
  }

  async function saveSchool(school: SchoolRecord, registrationEnabled: boolean) {
    if (busy) return;
    const reason = (schoolReasons[school.schoolId] ?? '').trim();
    if (!reason) {
      setSchoolError((current) => ({
        ...current,
        [school.schoolId]: t('admin.schoolRegistry.reasonRequired'),
      }));
      return;
    }
    setBusy(school.schoolId);
    setSchoolError((current) => ({ ...current, [school.schoolId]: '' }));
    try {
      await editSchool({
        ...identity,
        schoolId: school.schoolId,
        expectedRevision: school.revision,
        registrationEnabled,
        reason,
      });
      setSchoolReasons((current) => ({ ...current, [school.schoolId]: '' }));
    } catch (error) {
      setSchoolError((current) => ({
        ...current,
        [school.schoolId]: isConflict(error)
          ? t('admin.schoolRegistry.conflict')
          : t('admin.schoolRegistry.failed'),
      }));
    } finally {
      setBusy('');
    }
  }

  const editorCanApprove = editor
    ? Boolean(editor.draft.domain.trim()) &&
      Boolean(editor.draft.schoolId) &&
      editor.draft.evidence.some((item) => item.url.trim() && safeHref(item.url)) &&
      editor.draft.associationStatus === 'direct'
    : false;

  return (
    <section className="grid gap-6" data-testid="admin-school-registry">
      <p className="admin-help">{t('admin.schoolRegistry.intro')}</p>

      <div className="admin-toolbar">
        <label className="admin-search">
          {t('admin.schoolRegistry.search')}
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('admin.schoolRegistry.searchPlaceholder')}
          />
        </label>
        <label className="admin-search">
          {t('admin.schoolRegistry.statusFilter')}
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
          >
            {(['all', 'pending', 'approved', 'suspended'] as const).map((value) => (
              <option key={value} value={value}>
                {t(`admin.schoolRegistry.status.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => openNew()} disabled={Boolean(busy)}>
          {t('admin.schoolRegistry.addDomain')}
        </button>
      </div>

      <div>
        <h2>{t('admin.schoolRegistry.domainsTitle')}</h2>
        {!domains.length && <p className="admin-empty">{t('admin.schoolRegistry.empty')}</p>}
        <div className="registry-list">
          {domains.map((record) => (
            <article key={record._id} className="registry-card">
              <div className="registry-card-head">
                <div className="grid gap-1 min-w-0">
                  <strong className="break-words">@{record.domain}</strong>
                  <span className="registry-meta">
                    {record.schoolId
                      ? `${schoolName(schoolById(record.schoolId))} · ${record.schoolId}`
                      : t('admin.schoolRegistry.schoolNone')}
                  </span>
                </div>
                <span className="registry-meta">
                  <span data-ui="pill" data-tone={statusTone[record.status]}>
                    {t(`admin.schoolRegistry.status.${record.status}`)}
                  </span>
                  <span data-ui="pill">
                    {t(
                      record.associationStatus === 'direct'
                        ? 'admin.schoolRegistry.associationDirect'
                        : 'admin.schoolRegistry.associationAmbiguous',
                    )}
                  </span>
                  <span data-ui="pill">
                    {t('admin.schoolRegistry.revision', { revision: record.revision })}
                  </span>
                </span>
              </div>
              <div className="registry-meta">
                <span>
                  {t('admin.schoolRegistry.researchStatus')}: {record.researchStatus || '—'}
                </span>
                <span>
                  {t('admin.schoolRegistry.evidenceStrength')}: {record.evidenceStrength || '—'}
                </span>
                {record.audience.length > 0 && <span>{record.audience.join(', ')}</span>}
              </div>
              {record.evidence.length > 0 && (
                <details className="registry-evidence-view">
                  <summary>
                    {t('admin.schoolRegistry.viewEvidence', { count: record.evidence.length })}
                  </summary>
                  <ul>
                    {record.evidence.map((item, index) => {
                      const href = safeHref(item.url);
                      const meta = [
                        item.publishedDate
                          ? `${t('admin.schoolRegistry.evidencePublished')}: ${item.publishedDate}`
                          : '',
                        item.checkedDate
                          ? `${t('admin.schoolRegistry.evidenceChecked')}: ${item.checkedDate}`
                          : '',
                        typeof item.researchPass === 'number'
                          ? `${t('admin.schoolRegistry.evidenceResearchPass')}: ${item.researchPass}`
                          : '',
                        item.inspectionStatus
                          ? `${t('admin.schoolRegistry.evidenceInspectionStatus')}: ${item.inspectionStatus}`
                          : '',
                        item.inspectionMethod
                          ? `${t('admin.schoolRegistry.evidenceInspectionMethod')}: ${item.inspectionMethod}`
                          : '',
                        item.sourceId
                          ? `${t('admin.schoolRegistry.evidenceSourceId')}: ${item.sourceId}`
                          : '',
                      ].filter(Boolean);
                      return (
                        <li key={`${item.url}-${index}`}>
                          {href ? (
                            <a href={href} target="_blank" rel="noopener noreferrer">
                              {item.title || href}
                            </a>
                          ) : (
                            <span>{item.title || item.url}</span>
                          )}
                          {meta.length > 0 && (
                            <span className="admin-cell-secondary">{meta.join(' · ')}</span>
                          )}
                          {item.limitations && (
                            <span className="admin-cell-secondary">
                              {t('admin.schoolRegistry.evidenceLimitations')}: {item.limitations}
                            </span>
                          )}
                          {item.excerpt && <p className="registry-excerpt">{item.excerpt}</p>}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              )}
              {record.notes && <p className="registry-excerpt">{record.notes}</p>}
              <div className="registry-row-actions">
                <button type="button" disabled={Boolean(busy)} onClick={() => openEdit(record)}>
                  {t('admin.schoolRegistry.edit')}
                </button>
                {record.status !== 'approved' && (
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() => openEdit(record, 'approved')}
                  >
                    {t('admin.schoolRegistry.approve')}
                  </button>
                )}
                {record.status !== 'suspended' && (
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() => openEdit(record, 'suspended')}
                  >
                    {t('admin.schoolRegistry.suspend')}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>

      {editor && (
        <div
          ref={editorRef}
          className="registry-card registry-form-card"
          role="dialog"
          aria-label={t('admin.schoolRegistry.edit')}
        >
          <h2>
            {editor.record
              ? `${t('admin.schoolRegistry.edit')}: @${editor.record.domain}`
              : t('admin.schoolRegistry.addDomain')}
          </h2>
          {editor.record && (
            <p className="registry-meta">
              {t('admin.schoolRegistry.revision', { revision: editor.record.revision })}
            </p>
          )}
          <div className="registry-form">
            <label>
              {t('admin.schoolRegistry.domain')}
              <input
                type="text"
                value={editor.draft.domain}
                onChange={(event) => updateDraft({ domain: event.target.value })}
                placeholder="mails.example.edu.cn"
              />
            </label>
            <label>
              {t('admin.schoolRegistry.school')}
              <select
                value={editor.draft.schoolId}
                onChange={(event) => updateDraft({ schoolId: event.target.value })}
              >
                <option value="">{t('admin.schoolRegistry.schoolNone')}</option>
                {data.schools.map((school) => (
                  <option key={school.schoolId} value={school.schoolId}>
                    {schoolName(school)} ({school.schoolId})
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('admin.schoolRegistry.audience')}
              <input
                type="text"
                value={editor.draft.audience}
                onChange={(event) => updateDraft({ audience: event.target.value })}
                placeholder="student, staff"
              />
            </label>
            <label>
              {t('admin.schoolRegistry.researchStatus')}
              <input
                type="text"
                value={editor.draft.researchStatus}
                onChange={(event) => updateDraft({ researchStatus: event.target.value })}
              />
            </label>
            <label>
              {t('admin.schoolRegistry.evidenceStrength')}
              <input
                type="text"
                value={editor.draft.evidenceStrength}
                onChange={(event) => updateDraft({ evidenceStrength: event.target.value })}
              />
            </label>
            <label>
              {t('admin.schoolRegistry.association')}
              <select
                value={editor.draft.associationStatus}
                onChange={(event) =>
                  updateDraft({ associationStatus: event.target.value as AssociationStatus })
                }
              >
                <option value="direct">{t('admin.schoolRegistry.associationDirect')}</option>
                <option value="ambiguous">{t('admin.schoolRegistry.associationAmbiguous')}</option>
              </select>
            </label>
            <label>
              {t('admin.schoolRegistry.domainStatus')}
              <select
                value={editor.draft.status}
                onChange={(event) => updateDraft({ status: event.target.value as DomainStatus })}
              >
                {(['pending', 'approved', 'suspended'] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`admin.schoolRegistry.status.${value}`)}
                  </option>
                ))}
              </select>
            </label>
            {editor.draft.status === 'approved' && !editorCanApprove && (
              <p role="alert" className="registry-alert">
                {t('admin.schoolRegistry.approveBlocked')}
              </p>
            )}
            <fieldset className="registry-evidence">
              <legend>{t('admin.schoolRegistry.evidenceHeading')}</legend>
              {editor.draft.evidence.map((item, index) => (
                <div key={index} className="registry-evidence-item">
                  <label>
                    {t('admin.schoolRegistry.evidenceUrl')}
                    <input
                      type="url"
                      value={item.url}
                      onChange={(event) => updateEvidence(index, { url: event.target.value })}
                      placeholder="https://"
                    />
                  </label>
                  <label>
                    {t('admin.schoolRegistry.evidenceName')}
                    <input
                      type="text"
                      value={item.title}
                      onChange={(event) => updateEvidence(index, { title: event.target.value })}
                    />
                  </label>
                  <label>
                    {t('admin.schoolRegistry.evidenceChecked')}
                    <input
                      type="date"
                      value={item.checkedDate ?? ''}
                      onChange={(event) =>
                        updateEvidence(index, { checkedDate: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    {t('admin.schoolRegistry.evidenceExcerpt')}
                    <textarea
                      value={item.excerpt}
                      onChange={(event) => updateEvidence(index, { excerpt: event.target.value })}
                    />
                  </label>
                  <button
                    type="button"
                    className="admin-text-button"
                    onClick={() =>
                      updateDraft({ evidence: editor.draft.evidence.filter((_, i) => i !== index) })
                    }
                  >
                    {t('admin.schoolRegistry.removeEvidence')}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="admin-text-button"
                onClick={() =>
                  updateDraft({
                    evidence: [
                      ...editor.draft.evidence,
                      { url: '', title: '', checkedDate: '', excerpt: '' },
                    ],
                  })
                }
              >
                {t('admin.schoolRegistry.addEvidence')}
              </button>
            </fieldset>
            <label>
              {t('admin.schoolRegistry.notes')}
              <textarea
                aria-label={t('admin.schoolRegistry.notes')}
                value={editor.draft.notes}
                onChange={(event) => updateDraft({ notes: event.target.value })}
              />
            </label>
            <label>
              {t('admin.schoolRegistry.reason')}
              <input
                type="text"
                value={editor.draft.reason}
                onChange={(event) => updateDraft({ reason: event.target.value })}
                required
              />
            </label>
            {formError && (
              <p role="alert" className="registry-alert">
                {formError}
              </p>
            )}
            <div className="registry-row-actions">
              <button
                type="button"
                disabled={busy === 'domain'}
                onClick={() => void saveDraft()}
                data-tone="green"
                className="webgame-pixel-button"
              >
                {editor.record ? t('admin.schoolRegistry.save') : t('admin.schoolRegistry.create')}
              </button>
              <button type="button" disabled={busy === 'domain'} onClick={() => setEditor(null)}>
                {t('admin.schoolRegistry.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      <div>
        <h2>{t('admin.schoolRegistry.schoolsTitle')}</h2>
        {!schools.length && <p className="admin-empty">{t('admin.schoolRegistry.noSchools')}</p>}
        {schools.length > 0 && (
          <div className="admin-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t('admin.schoolRegistry.school')}</th>
                  <th>{t('admin.schoolRegistry.aliases')}</th>
                  <th>{t('admin.schoolRegistry.registrationEnabled')}</th>
                  <th>{t('admin.schoolRegistry.reason')}</th>
                  <th>{t('admin.action')}</th>
                </tr>
              </thead>
              <tbody>
                {schools.map((school) => (
                  <tr key={school.schoolId}>
                    <td>
                      {schoolName(school)}
                      <span className="admin-cell-secondary">{school.schoolId}</span>
                    </td>
                    <td>{school.aliases.join(', ') || '—'}</td>
                    <td>
                      {school.registrationEnabled ? t('admin.yes') : t('admin.no')}
                      <span className="admin-cell-secondary">
                        {t('admin.schoolRegistry.revision', { revision: school.revision })}
                      </span>
                    </td>
                    <td>
                      <input
                        type="text"
                        aria-label={`${t('admin.schoolRegistry.reason')} (${school.schoolId})`}
                        value={schoolReasons[school.schoolId] ?? ''}
                        onChange={(event) =>
                          setSchoolReasons((current) => ({
                            ...current,
                            [school.schoolId]: event.target.value,
                          }))
                        }
                      />
                      {schoolError[school.schoolId] && (
                        <span role="alert" className="registry-alert">
                          {schoolError[school.schoolId]}
                        </span>
                      )}
                    </td>
                    <td>
                      <div className="registry-row-actions">
                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() => void saveSchool(school, !school.registrationEnabled)}
                        >
                          {school.registrationEnabled
                            ? t('admin.schoolRegistry.disableRegistration')
                            : t('admin.schoolRegistry.enableRegistration')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <h2>{t('admin.schoolRegistry.auditTitle')}</h2>
        {!data.audit.length && (
          <p className="admin-empty">{t('admin.schoolRegistry.auditEmpty')}</p>
        )}
        {data.audit.length > 0 && (
          <div className="admin-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t('admin.time')}</th>
                  <th>{t('admin.schoolRegistry.entity')}</th>
                  <th>{t('admin.actor')}</th>
                  <th>{t('admin.reason')}</th>
                  <th>{t('admin.schoolRegistry.change')}</th>
                </tr>
              </thead>
              <tbody>
                {data.audit.map((entry) => (
                  <tr key={entry._id}>
                    <td>{new Date(entry.at).toLocaleString(locale)}</td>
                    <td>{entry.entityKey}</td>
                    <td>{entry.administrator}</td>
                    <td>{entry.reason}</td>
                    <td>
                      <details>
                        <summary>{t('admin.schoolRegistry.viewChange')}</summary>
                        {entry.before && <pre className="registry-diff">{entry.before}</pre>}
                        <pre className="registry-diff">{entry.after}</pre>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
