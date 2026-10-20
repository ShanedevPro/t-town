import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  CaretLeft,
  CaretRight,
  CheckCircle,
  GraduationCap,
  Info,
  PencilSimple,
} from '@phosphor-icons/react';
import { academicFields } from '../../../convex/campus/entry';
import {
  defaultPortraitPreset,
  isPortraitPreset,
  portraitAsset,
  profileRoleForStage,
  selectableGenders,
  staffRoles,
  type CharacterProfileFields,
  type ProfileRole,
} from '../../../shared/characterProfile';
import {
  characterLabel,
  defaultStudentAppearance,
  resolveCharacterKey,
  studentPresets,
} from '../../../data/characterCatalog';
import { getCharacterPortraitData } from '../game-shell/CharacterPortrait';
import { PortraitPicker, type PortraitUploadResult } from './PortraitPicker';
import {
  canContinueCharacterStep,
  changeCharacterRole,
  characterPayload,
  characterSteps,
  studyStages,
  type CharacterDraft,
  type CharacterStep,
} from './characterWizardState';
import { characterWizardCopy } from './characterWizardCopy';
import './profile-beta.css';
import './character-wizard.css';

function MapSprite({
  appearance,
  label,
  large = false,
}: {
  appearance: string;
  label: string;
  large?: boolean;
}) {
  const sprite = getCharacterPortraitData(appearance, 'lg');
  return (
    <span
      className={`cw-map-sprite${large ? ' cw-map-sprite-large' : ''}`}
      role="img"
      aria-label={label}
    >
      <span style={sprite.spriteStyle} />
    </span>
  );
}

export function CharacterSetupForm({
  initial,
  schoolName,
  email: _email,
  onSave,
  onBack,
  onUpload,
  onSwitchAccount,
  editing = false,
}: {
  initial?: Partial<CharacterProfileFields>;
  schoolName: string;
  email: string;
  onSave: (fields: CharacterProfileFields) => Promise<void>;
  onBack?: () => void;
  onSwitchAccount?: () => Promise<void>;
  onUpload: (
    bytes: ArrayBuffer,
    crop: { x: number; y: number; size: number },
  ) => Promise<PortraitUploadResult>;
  editing?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [switchError, setSwitchError] = useState('');
  const language = i18n.resolvedLanguage ?? 'en';
  const en = language.startsWith('en');
  const copy = characterWizardCopy[en ? 'en' : 'zh'];
  const [draft, setDraft] = useState<CharacterDraft>(() => ({
    nickname: initial?.nickname ?? '',
    avatar: resolveCharacterKey(initial?.avatar ?? defaultStudentAppearance),
    profileRole: initial ? (initial.profileRole ?? profileRoleForStage(initial.stage)) : '',
    stage: initial?.stage ?? '',
    staffRole: initial?.staffRole,
    gender: selectableGenders.some((g) => g === initial?.gender) ? initial?.gender : undefined,
    schoolOrDepartment: initial?.schoolOrDepartment ?? '',
    major: initial?.major ?? '',
    academicField: initial?.academicField ?? 'unspecified',
    ...(initial?.portraitStorageId
      ? { portraitStorageId: initial.portraitStorageId, portraitUrl: initial.portraitUrl }
      : { portraitPresetId: initial?.portraitPresetId ?? defaultPortraitPreset }),
  }));
  const [step, setStep] = useState<CharacterStep>(editing ? 'review' : 'portrait');
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [portraitPending, setPortraitPending] = useState(false);
  const [error, setError] = useState('');
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showEdits, setShowEdits] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const submission = useRef(false);
  const steps = characterSteps(draft.profileRole);
  const index = steps.indexOf(step);
  const locked = busy || moving || portraitPending || switchingAccount;
  const valid = canContinueCharacterStep(step, draft);
  const titleKey = {
    portrait: 'portraitTitle',
    appearance: 'appearanceTitle',
    nickname: 'nicknameTitle',
    identity: 'identityTitle',
    study: 'studyTitle',
    staff: 'staffTitle',
    gender: 'genderTitle',
    details: 'detailsTitle',
    review: 'reviewTitle',
  } as const;
  const portraitSrc =
    draft.portraitUrl ??
    `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${portraitAsset(isPortraitPreset(draft.portraitPresetId) ? draft.portraitPresetId : defaultPortraitPreset)}`;
  const avatarName = characterLabel(draft.avatar, language);
  const appearanceIndex = Math.max(
    0,
    studentPresets.findIndex(([id]) => id === draft.avatar),
  );
  const appearancePage = Math.floor(appearanceIndex / 4);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [step]);
  const update = (patch: Partial<CharacterDraft>) => {
    setDraft((old) => ({ ...old, ...patch }));
    setError('');
  };
  function go(next: CharacterStep) {
    if (locked) return;
    setError('');
    setShowPrivacy(false);
    setShowEdits(false);
    setMoving(true);
    timer.current = setTimeout(
      () => {
        setStep(next);
        setMoving(false);
      },
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150,
    );
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || submission.current) return;
    if (!valid) {
      setError(copy.invalid);
      return;
    }
    if (step !== 'review') {
      go(steps[index + 1]);
      return;
    }
    submission.current = true;
    setBusy(true);
    setError('');
    try {
      await onSave(characterPayload(draft));
    } catch {
      setError(copy.saveError);
    } finally {
      submission.current = false;
      setBusy(false);
    }
  }
  async function switchAccount() {
    if (!onSwitchAccount || locked) return;
    setSwitchingAccount(true);
    setSwitchError('');
    try {
      await onSwitchAccount();
    } catch {
      setSwitchError(t('entry.authSignOutFailed'));
    } finally {
      setSwitchingAccount(false);
    }
  }
  function choices(
    values: readonly string[],
    selected: string | undefined,
    select: (value: string) => void,
    icons = false,
  ) {
    return (
      <div className="cw-choices" role="radiogroup" aria-labelledby="cw-heading">
        {values.map((value) => {
          const Icon =
            value === 'student' ? BookOpen : value === 'faculty_staff' ? Briefcase : GraduationCap;
          return (
            <label key={value} className={`cw-choice${selected === value ? ' is-selected' : ''}`}>
              <input
                type="radio"
                name={`cw-${step}`}
                value={value}
                checked={selected === value}
                disabled={locked}
                onChange={() => select(value)}
              />
              {icons && <Icon className="cw-role-icon" size={38} weight="duotone" aria-hidden />}
              <span>{copy[value as keyof typeof copy]}</span>
              {selected === value && (
                <CheckCircle className="cw-choice-check" weight="fill" size={27} aria-hidden />
              )}
            </label>
          );
        })}
      </div>
    );
  }
  return (
    <section
      className="cw-wizard"
      data-testid="character-setup-form"
      data-step={step}
      aria-busy={busy}
    >
      <header className="cw-header">
        <button
          type="button"
          className="cw-back"
          aria-label={copy.back}
          disabled={locked || (index === 0 && !onBack)}
          onClick={() => (index === 0 ? onBack?.() : go(steps[index - 1]))}
        >
          <ArrowLeft size={23} weight="bold" />
        </button>
        <div className="cw-progress" aria-label={`${index + 1} / ${steps.length}`}>
          <span>
            <strong>{String(index + 1).padStart(2, '0')}</strong> /{' '}
            {String(steps.length).padStart(2, '0')}
          </span>
          <progress
            value={index + 1}
            max={steps.length}
            aria-label={en ? 'Character setup progress' : '角色创建进度'}
          />
          <div className="cw-progress-segments" aria-hidden>
            {steps.map((item, i) => (
              <span key={item} className={i <= index ? 'is-complete' : ''} />
            ))}
          </div>
        </div>
      </header>
      <form className="cw-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className={`cw-step${moving ? ' is-leaving' : ''}`}>
          <h1 id="cw-heading" ref={heading} tabIndex={-1} className="cw-title">
            {copy[titleKey[step]]}
            {step === 'details' && <small>{copy.optional}</small>}
            {step === 'gender' && (
              <button
                type="button"
                className="cw-info"
                aria-label={copy.genderPrivacy}
                aria-expanded={showPrivacy}
                aria-controls="cw-privacy"
                onClick={() => setShowPrivacy(!showPrivacy)}
              >
                <Info size={23} />
              </button>
            )}
          </h1>
          {showPrivacy && step === 'gender' && (
            <p id="cw-privacy" className="cw-privacy">
              {copy.genderPrivacy}
            </p>
          )}
          <div hidden={step !== 'portrait'}>
            <PortraitPicker
              wizard
              value={draft}
              onDraftChange={setPortraitPending}
              onChange={(value) =>
                update({
                  portraitPresetId: undefined,
                  portraitStorageId: undefined,
                  portraitUrl: undefined,
                  ...value,
                })
              }
              onUpload={onUpload}
            />
          </div>
          {step === 'appearance' && (
            <div className="cw-appearance">
              <div className="cw-character-stage">
                <button
                  type="button"
                  className="cw-arrow"
                  aria-label={copy.previousAppearance}
                  onClick={() =>
                    update({
                      avatar:
                        studentPresets[
                          (appearanceIndex - 1 + studentPresets.length) % studentPresets.length
                        ][0],
                    })
                  }
                  disabled={locked}
                >
                  <CaretLeft size={27} />
                </button>
                <MapSprite appearance={draft.avatar} label={avatarName} large />
                <button
                  type="button"
                  className="cw-arrow"
                  aria-label={copy.nextAppearance}
                  onClick={() =>
                    update({
                      avatar: studentPresets[(appearanceIndex + 1) % studentPresets.length][0],
                    })
                  }
                  disabled={locked}
                >
                  <CaretRight size={27} />
                </button>
              </div>
              <p className="cw-appearance-name" aria-live="polite">
                {avatarName}
              </p>
              <div className="cw-appearance-grid">
                {studentPresets.slice(appearancePage * 4, appearancePage * 4 + 4).map(([id]) => (
                  <button
                    type="button"
                    key={id}
                    aria-label={characterLabel(id, language)}
                    aria-pressed={id === draft.avatar}
                    disabled={locked}
                    className={id === draft.avatar ? 'is-selected' : ''}
                    onClick={() => update({ avatar: id })}
                  >
                    <MapSprite appearance={id} label={characterLabel(id, language)} />
                    {id === draft.avatar && (
                      <CheckCircle
                        className="cw-selected-icon"
                        size={24}
                        weight="fill"
                        aria-hidden
                      />
                    )}
                  </button>
                ))}
              </div>
              <div className="cw-pages">
                {[0, 1, 2].map((page) => (
                  <button
                    type="button"
                    key={page}
                    disabled={locked}
                    aria-label={`${en ? 'Appearance group' : '形象组'} ${page + 1}`}
                    aria-pressed={appearancePage === page}
                    onClick={() => update({ avatar: studentPresets[page * 4][0] })}
                  >
                    {page + 1}
                  </button>
                ))}
              </div>
            </div>
          )}
          {step === 'nickname' && (
            <div className="cw-name-step">
              <img className="cw-name-portrait" src={portraitSrc} alt="" />
              <label className="cw-field">
                <span className="sr-only">{copy.nickname}</span>
                <input
                  value={draft.nickname}
                  maxLength={40}
                  autoComplete="nickname"
                  aria-label={copy.nickname}
                  onChange={(e) => update({ nickname: e.target.value })}
                  disabled={locked}
                />
              </label>
              <span className="cw-counter">{draft.nickname.length} / 40</span>
            </div>
          )}
          {step === 'identity' &&
            choices(
              ['student', 'faculty_staff', 'alumni'],
              draft.profileRole,
              (value) => setDraft((old) => changeCharacterRole(old, value as ProfileRole)),
              true,
            )}
          {step === 'study' &&
            choices(studyStages, draft.stage, (value) => update({ stage: value }))}
          {step === 'staff' &&
            choices(staffRoles, draft.staffRole, (value) =>
              update({ staffRole: value as CharacterProfileFields['staffRole'] }),
            )}
          {step === 'gender' &&
            choices(selectableGenders, draft.gender, (value) =>
              update({ gender: value as CharacterProfileFields['gender'] }),
            )}
          {step === 'details' && (
            <div className="cw-details">
              <label className="cw-field">
                <span>{copy.department}</span>
                <input
                  maxLength={100}
                  value={draft.schoolOrDepartment}
                  placeholder={copy.departmentPlaceholder}
                  disabled={locked}
                  onChange={(e) => update({ schoolOrDepartment: e.target.value })}
                />
              </label>
              <label className="cw-field">
                <span>{copy.major}</span>
                <input
                  maxLength={100}
                  value={draft.major}
                  placeholder={copy.majorPlaceholder}
                  disabled={locked}
                  onChange={(e) => update({ major: e.target.value })}
                />
              </label>
              <label className="cw-field">
                <span>{copy.field}</span>
                <select
                  value={draft.academicField}
                  disabled={locked}
                  onChange={(e) => update({ academicField: e.target.value })}
                >
                  <option value="unspecified">{copy.unspecified}</option>
                  {academicFields
                    .filter((f) => f.id !== 'unspecified')
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {en ? f.englishName : f.chineseName}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          )}
          {step === 'review' && (
            <div className="cw-review">
              <div className="cw-review-identity">
                <img src={portraitSrc} alt="" />
                <h2>{draft.nickname}</h2>
                <p>
                  {schoolName}
                  {schoolName && ' · '}
                  {draft.profileRole === 'student'
                    ? copy[draft.stage as keyof typeof copy]
                    : draft.profileRole === 'faculty_staff' && draft.staffRole
                      ? copy[draft.staffRole]
                      : draft.profileRole
                        ? copy[draft.profileRole]
                        : ''}
                </p>
                <button
                  type="button"
                  className="cw-edit"
                  disabled={locked}
                  aria-expanded={showEdits}
                  onClick={() => setShowEdits(!showEdits)}
                >
                  <PencilSimple size={19} />
                  {copy.edit}
                </button>
              </div>
              <MapSprite appearance={draft.avatar} label={avatarName} large />
              {showEdits && (
                <nav className="cw-edit-menu" aria-label={copy.edit}>
                  {steps
                    .filter((s) => s !== 'review')
                    .map((s) => (
                      <button type="button" key={s} onClick={() => go(s)}>
                        {copy[titleKey[s]]}
                        <ArrowRight size={17} />
                      </button>
                    ))}
                </nav>
              )}
            </div>
          )}
        </div>
        <footer className="cw-footer">
          {onSwitchAccount && (
            <button type="button" className="cw-skip" disabled={locked} onClick={() => void switchAccount()}>
              {t('entry.useAnotherEmail')}
            </button>
          )}
          {switchError && <p className="cw-error" role="alert">{switchError}</p>}
          {error && (
            <p className="cw-error" role="alert">
              {error}
            </p>
          )}
          {step === 'review' && !valid && (
            <p className="cw-error" role="status">
              {copy.invalid}
            </p>
          )}
          {step === 'details' && (
            <button
              type="button"
              className="cw-skip"
              disabled={locked}
              onClick={() => {
                update({ schoolOrDepartment: '', major: '', academicField: 'unspecified' });
                go('review');
              }}
            >
              {copy.skip}
            </button>
          )}
          <button type="submit" className="cw-primary" disabled={locked || !valid}>
            {busy
              ? copy.saving
              : step === 'review'
                ? editing
                  ? copy.save
                  : copy.meetCompanion
                : copy.next}
            {!busy && <ArrowRight size={24} weight="bold" aria-hidden />}
          </button>
        </footer>
      </form>
    </section>
  );
}
