import { CharacterSetupForm } from './CharacterSetupForm';
import { ClerkCharacterSetupForm } from './ClerkCharacterSetupForm';
import { EntryPasswordInput } from './EntryPasswordInput';
import { getNewPasswordLengthIssue } from './passwordGuidance';
import { BetaWaitingScreen } from './BetaWaitingScreen';
import { ClerkBetaWaitingScreen } from './ClerkBetaWaitingScreen';
import {
  AccountEntryRequests,
  resolveAccountEntry,
  signOutEntryAccount,
  type AccountEntryIntent,
  type VerifiedRegistrationInput,
} from './accountEntryFlow';
import type { CharacterProfileFields } from '../../../shared/characterProfile';
import { useSchoolRegistry } from './SchoolRegistryContext';
import { RegistrationEmailHelp, RegistrationEmailReport } from './EmailIssueLink';
import {
  ButtonHTMLAttributes,
  FormEvent,
  ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useClerk, useSignIn, useSignUp, useUser } from '@clerk/clerk-react';
import { useTranslation } from 'react-i18next';
import {
  classifyVerifiedEmail,
  type CampusAccessMode,
  type CampusId,
  type CampusEmailClassification,
} from '../../../convex/campus/entry';
import { buildCampusEntryState, type CampusEntryState } from '../../../convex/campus/entryState';
import type { CampusInviteStatus } from '../../../convex/campus/invites';
import {
  buildCampusProfileRecord,
  type CampusProfileRecord,
} from '../../../convex/campus/campusProfile';
import { resolveClerkEntrySession } from './clerkSession';
import { matchesRegistrationEligibility, resolveRegistrationEmailGate, validateRegistrationUniversity, type RegistrationEligibility } from './registrationGate';
import { INVITED_GUEST_AFFILIATION_ID, invitedGuestLabel } from '../../../shared/schoolRegistry';
import { UniversityPicker, useUniversityCopy } from './UniversityPicker';
import {
  getRegistrationUniversity,
  registrationUniversityForIdentity,
  type RegistrationUniversityId,
} from '../../../shared/registrationUniversities';
import { LanguageSwitcher } from './LanguageSwitcher';
import { EntryIntro, prepareIntroOpening } from './intro/EntryIntro';
import { fadeEntryElement } from './entryTransition';
import { introCopy } from './intro/story';
import { clearIntroProgress, readIntroProgress } from './intro/progress';
import {
  beginForgotPassword,
  beginSignIn,
  beginSignUp,
  completeForgotPassword,
  completeSignInEmailCode,
  completeSignUp,
  getClerkErrorMessage,
  getObscuredIdentifierTransition,
  resendEmailCode,
  EMAIL_RESEND_COOLDOWN_SECONDS,
  getEmailResendRemaining,
  getClerkRateLimitSeconds,
} from './authFlow';
import {
  DEFAULT_ENTRY_PREVIEW_ID,
  ENTRY_PREVIEWS,
  FIRST_BATCH_ENTRY_PREVIEW_IDS,
  entryAssetPath,
  type EntryPreviewId,
} from './entryPreviews';
import './entry-landing.css';
import { toUserFacingError } from '../../userFacingErrors';
import {
  BETA_PRIVACY_CONSENT_VERSION,
  BetaApplicationSubmissionError,
  prepareBetaApplicationSubmission,
  type BetaApplicationReceipt,
  type BetaApplicationSubmission,
  type BetaParticipationIntent,
  type BetaFeatureInterest,
} from './betaApplication';
import { consumePublicVisitorIntent, type PublicVisitorCampusId } from '../../localCampusState';


const demoSupportedEmail = import.meta.env.VITE_TTOWN_QA_EMAIL ?? '';
const demoTokenIdentifier = import.meta.env.VITE_TTOWN_QA_TOKEN_IDENTIFIER;
const CLERK_CONVEX_AUTH_GRACE_MS = 15_000;
type EntryPreview = (typeof ENTRY_PREVIEWS)[number];

function getDemoAuthTokenIdentifier(email: string) {
  return email.trim().toLowerCase() === demoSupportedEmail.trim().toLowerCase()
    ? demoTokenIdentifier
    : undefined;
}

const entryPreviewById = new Map<EntryPreviewId, EntryPreview>(
  ENTRY_PREVIEWS.map((preview) => [preview.id, preview]),
);

function getEntryPreview(previewId: EntryPreviewId): EntryPreview {
  const preview = entryPreviewById.get(previewId);
  if (!preview) {
    throw new Error(`Missing entry preview: ${previewId}`);
  }

  return preview;
}

function previewIdForCampus(campusId?: string | null): EntryPreviewId {
  if (campusId === 'thu_town') {
    return 'thu-town';
  }
  if (campusId === 'pku_town') {
    return 'pku-town';
  }

  return 'ttown';
}

function publicVisitorCampusIdForPreview(previewId: EntryPreviewId): PublicVisitorCampusId | null {
  if (previewId === 'thu-town') return 'thu_town';
  return null;
}

type EntryScreen =
  | 'landing'
  | 'beta_application'
  | 'auth_choice'
  | 'intro'
  | 'login'
  | 'register_email_gate'
  | 'register'
  | 'forgot_password'
  | 'entry_loading'
  | 'entry_error'
  | 'campus_profile'
  | 'beta_not_invited'
  | 'campus_not_ready'
  | 'waitlist'
  | 'email_not_supported';

export type GameEntryHandoff = {
  campusId: CampusId;
  accessMode: CampusAccessMode;
  profile: CampusProfileRecord | null;
  verifiedEmail?: string;
  tokenIdentifier?: string;
  openBetaApplication?: boolean;
  showWelcomeGroup?: boolean;
  openCompanionOnboarding?: boolean;
};

export type EntryCampusProfileMutationInput = {
  tokenIdentifier: string;
  verifiedEmail: string;
  homeUniversityId: string;
  nickname: string;
  avatar: string;
  portraitId?: string;
  portraitPresetId?: string;
  portraitStorageId?: string;
  profileRole?: string;
  staffRole?: string;
  gender?: string;
  stage: string;
  schoolOrDepartment: string;
  residentialCollege?: string;
  major?: string;
  academicField: string;
};

export type EntryCampusRequestInput = {
  tokenIdentifier: string;
  verifiedEmail: string;
};

export type EntryStateResolverInput = {
  tokenIdentifier: string;
  verifiedEmail: string;
};

export type EntryStateStatus = 'ready' | 'loading' | 'unavailable';
type AsyncEntryResult = Promise<unknown> | void;
type RegistrationEligibilityResolver = (email: string) => Promise<RegistrationEligibility>;
export type BetaApplicationSubmitter = (
  input: BetaApplicationSubmission,
) => Promise<BetaApplicationReceipt>;

export function EntryFlow({
  onEnterGame,
  onRegisterVerified,
  onRedeemBetaCode,
  onUploadPortrait,
  previewGeneration,
  developmentSession,
  onEnterPublicVisitor,
  startAuthenticationFromPublicVisitor = false,
  onCancelPublicVisitorIntent,
  onResolveEntryState,
  entryStateStatus = 'ready',
  onSaveCampusProfile,
  onRequestCampus,
  onCheckRegistrationEligibility,
  onSubmitBetaApplication,
  betaApplicationAfterSubmit,
  waitlistContent,
  onDeleteAccount,
  applicationRequired = false,
  profileEditRequested = false,
  profileToEdit,
}: {
  onEnterGame: (handoff: GameEntryHandoff) => void;
  onRegisterVerified?: (input: VerifiedRegistrationInput) => Promise<unknown>;
  onRedeemBetaCode?: (input: EntryStateResolverInput & {code:string}) => Promise<{accepted:boolean;retryAfterMs?:number}>;
  onUploadPortrait?: (input: EntryStateResolverInput & {bytes:ArrayBuffer;crop:{x:number;y:number;size:number}}) => Promise<{portraitStorageId:string;portraitUrl:string}>;
  previewGeneration?: string | null;
  developmentSession?: { email: string; token: string } | null;
  onEnterPublicVisitor?: (campusId: PublicVisitorCampusId) => void;
  startAuthenticationFromPublicVisitor?: boolean;
  onCancelPublicVisitorIntent?: () => void;
  onResolveEntryState?: (
    input: EntryStateResolverInput,
  ) => Promise<CampusEntryState> | CampusEntryState;
  entryStateStatus?: EntryStateStatus;
  onSaveCampusProfile?: (input: EntryCampusProfileMutationInput) => AsyncEntryResult;
  onRequestCampus?: (input: EntryCampusRequestInput) => AsyncEntryResult;
  onCheckRegistrationEligibility?: RegistrationEligibilityResolver;
  onSubmitBetaApplication?: BetaApplicationSubmitter;
  betaApplicationAfterSubmit?: ReactNode;
  waitlistContent?: ReactNode;
  onDeleteAccount?: () => Promise<void>;
  applicationRequired?: boolean;
  profileEditRequested?: boolean;
  profileToEdit?: CampusProfileRecord | null;
}) {
  const registry = useSchoolRegistry();
  const { t, i18n } = useTranslation();
  const clerkConfigured = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
  const allowWaitlist = false;
  const [screen, setScreen] = useState<EntryScreen>(() => {
    if (
      !profileEditRequested &&
      !startAuthenticationFromPublicVisitor &&
      readIntroProgress()?.phase === 'intro'
    )
      return 'intro';
    return startAuthenticationFromPublicVisitor ? 'auth_choice' : 'landing';
  });
  const [publicVisitorRegistrationActive, setPublicVisitorRegistrationActive] = useState(
    startAuthenticationFromPublicVisitor,
  );
  const [introEntrance, setIntroEntrance] = useState(false);
  const [tokenIdentifier, setTokenIdentifier] = useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [accountClassification, setAccountClassification] = useState<{
    token: string | null; classification: CampusEmailClassification;
  } | null>(null);
  const [profile, setProfile] = useState<CampusProfileRecord | null>(null);
  const [activationWaitingState, setActivationWaitingState] = useState<Pick<CampusEntryState,
    'invitationCodeRequired' | 'activationWaitingReason'>>({});
  const pendingRegistration = useRef(false);
  const entryRequests = useRef(new AccountEntryRequests());
  const restoredLocalSession = useRef(false);
  const [inviteStatus, setInviteStatus] = useState<CampusInviteStatus>('not_required');
  const [emailError, setEmailError] = useState('');
  const [registrationEmail, setRegistrationEmail] = useState('');
  const [registrationUniversity, setRegistrationUniversity] = useState<
    RegistrationUniversityId | ''
  >('');
  const [rejectedEmail, setRejectedEmail] = useState<string | null>(null);
  const [campusRequested, setCampusRequested] = useState(false);
  const [campusRequesting, setCampusRequesting] = useState(false);
  const [campusRequestError, setCampusRequestError] = useState('');
  const [selectedPreview, setSelectedPreview] = useState<EntryPreviewId>(DEFAULT_ENTRY_PREVIEW_ID);
  const resumedProfileEdit = useRef(false);

  const entryState: CampusEntryState = useMemo(
    () =>
      buildCampusEntryState({
        tokenIdentifier,
        verifiedEmail,
        profile,
        classification: verifiedEmail
          ? accountClassification?.token === tokenIdentifier && accountClassification.classification.email === verifiedEmail
            ? accountClassification.classification
            : profile?.verifiedEmail === verifiedEmail
            ? {
                ...classifyVerifiedEmail(verifiedEmail, registry),
                status: 'supported',
                homeUniversityId: profile.homeUniversityId,
                campusId: 'thu_town',
                accessMode: 'full',
                affiliationType: profile.affiliationType,
                availableDestinations: [{ campusId: 'thu_town', accessMode: 'full' }],
              }
            : classifyVerifiedEmail(verifiedEmail, registry)
          : undefined,
        inviteAccess: {
          allowed: !['not_invited', 'expired', 'revoked'].includes(inviteStatus),
          status: inviteStatus,
        },
      }),
    [inviteStatus, tokenIdentifier, verifiedEmail, profile, registry, accountClassification],
  );

  const resetEntryState = useCallback(() => {
    entryRequests.current.invalidate();
    clearIntroProgress();
    if (publicVisitorRegistrationActive) {
      onCancelPublicVisitorIntent?.();
      setPublicVisitorRegistrationActive(false);
    }
    setScreen('landing');
    setTokenIdentifier(null);
    setVerifiedEmail(null);
    setAccountClassification(null);
    setProfile(null);
    setInviteStatus('not_required');
    setEmailError('');
    pendingRegistration.current=false;
    if (!clerkConfigured) localStorage.removeItem('ttown-beta-session-v1');
    setRegistrationEmail('');
    setRegistrationUniversity('');
    setRejectedEmail(null);
    setCampusRequested(false);
    setCampusRequesting(false);
    setCampusRequestError('');
    setSelectedPreview(DEFAULT_ENTRY_PREVIEW_ID);
  }, [clerkConfigured, onCancelPublicVisitorIntent, publicVisitorRegistrationActive]);

  useEffect(() => () => {
    entryRequests.current.invalidate();
    // Strict Mode replays mount effects in development. Allow the new effect
    // to restore the session after invalidating the first, abandoned request.
    restoredLocalSession.current = false;
    restoredStarterToken.current = null;
    resumedProfileEdit.current = false;
  }, []);

  useEffect(() => {
    if (screen !== 'entry_loading' || entryStateStatus === 'ready' || !tokenIdentifier) {
      return;
    }

    const timeout = setTimeout(() => {
      setEmailError(t('entry.authError'));
      setScreen('entry_error');
    }, CLERK_CONVEX_AUTH_GRACE_MS);

    return () => clearTimeout(timeout);
  }, [entryStateStatus, screen, t, tokenIdentifier]);

  const rejectAuth = useCallback(
    (email?: string) => {
      setTokenIdentifier(null);
      setVerifiedEmail(null);
      setProfile(null);
      setRejectedEmail(email ?? null);
      setEmailError(t('entry.emailNotSupported'));
      setScreen('email_not_supported');
    },
    [t],
  );

  function startAuth(mode: 'login' | 'register' | 'forgot_password', email?: string) {
    entryRequests.current.invalidate();
    pendingRegistration.current = false;
    setTokenIdentifier(null);
    setVerifiedEmail(null);
    setProfile(null);
    if (email !== undefined) setRegistrationEmail(email.trim().toLowerCase());
    if (mode !== 'register') {
      clearIntroProgress();
      setRegistrationUniversity('');
    }
    setEmailError('');
    setRejectedEmail(null);
    setScreen(mode === 'register' && clerkConfigured ? 'register_email_gate' : mode);
  }

  const completeAuth = useCallback(
    (email: string, authTokenIdentifier?: string, requestedIntent?: AccountEntryIntent) => {
      const classification = classifyVerifiedEmail(email, registry);
      const intent = requestedIntent ?? (pendingRegistration.current ? 'register' : 'resume');
      if (!onResolveEntryState) {
        setEmailError(t('entry.authError'));
        setScreen('entry_error');
        return;
      }

      const nextTokenIdentifier =
        authTokenIdentifier ??
        `demo:${previewGeneration ? `${previewGeneration}:` : ''}${classification.email}`;
      setTokenIdentifier(nextTokenIdentifier);
      setVerifiedEmail(classification.email);
      setRejectedEmail(null);
      setEmailError('');
      if (!clerkConfigured) setRegistrationEmail(classification.email);
      setSelectedPreview(
        previewIdForCampus(classification.campusId ?? classification.homeUniversityId),
      );

      if (entryStateStatus === 'loading') {
        setScreen('entry_loading');
        return;
      }

      if (entryStateStatus === 'unavailable') {
        // Clerk can become ready a moment before Convex has exchanged the
        // session for its template token. Keep the user in a bounded loading
        // state; the observer retries when Convex auth becomes ready, while
        // the grace timer above turns a real failure into an explicit error.
        setScreen('entry_loading');
        return;
      }

      setScreen('entry_loading');
      return entryRequests.current.run(
        classification.email,
        (isCurrent) =>
          resolveAccountEntry({
            identity: { tokenIdentifier: nextTokenIdentifier, verifiedEmail: classification.email },
            intent,
            clerkConfigured,
            homeUniversityId: intent === 'register' ? registrationUniversity || undefined : undefined,
            register: onRegisterVerified,
            resolve: onResolveEntryState,
            onRegistered: () => {
              if (!isCurrent()) return;
              pendingRegistration.current = false;
            },
          }),
        (persistedEntryState) => {
          if (!clerkConfigured && previewGeneration && !developmentSession)
            localStorage.setItem(
              'ttown-beta-session-v1',
              JSON.stringify({
                generation: previewGeneration,
                email: classification.email,
                token: nextTokenIdentifier,
              }),
            );
          setTokenIdentifier(persistedEntryState.tokenIdentifier);
          setProfile(persistedEntryState.profile);
          setAccountClassification(persistedEntryState.classification ? {
            token: persistedEntryState.tokenIdentifier, classification: persistedEntryState.classification,
          } : null);
          setInviteStatus(persistedEntryState.inviteStatus);
          const publicVisitorIntent =
            publicVisitorRegistrationActive && persistedEntryState.isAuthenticated
              ? consumePublicVisitorIntent()
              : null;
          if (publicVisitorIntent) {
            setPublicVisitorRegistrationActive(false);
          }

          if (persistedEntryState.recommendedNextScreen === 'waitlist') {
            setActivationWaitingState({
              invitationCodeRequired: persistedEntryState.invitationCodeRequired,
              activationWaitingReason: persistedEntryState.activationWaitingReason,
            });
            setScreen('waitlist');
            return;
          }
          if (persistedEntryState.recommendedNextScreen === 'email_not_supported') {
            rejectAuth(classification.email);
            return;
          }
          if (persistedEntryState.recommendedNextScreen === 'campus_not_ready') {
            setScreen('campus_not_ready');
            return;
          }
          if (
            persistedEntryState.recommendedNextScreen === 'visitor' &&
            persistedEntryState.campusId &&
            persistedEntryState.verifiedEmail &&
            persistedEntryState.tokenIdentifier
          ) {
            onEnterGame({
              campusId: persistedEntryState.campusId,
              accessMode: 'visitor',
              profile: null,
              verifiedEmail: persistedEntryState.verifiedEmail,
              tokenIdentifier: persistedEntryState.tokenIdentifier,
              openBetaApplication: Boolean(publicVisitorIntent),
            });
            return;
          }

          if (persistedEntryState.profile && persistedEntryState.campusId && !profileEditRequested) {
            onEnterGame({
              campusId: persistedEntryState.campusId,
              accessMode: persistedEntryState.accessMode,
              profile: persistedEntryState.profile,
              verifiedEmail: persistedEntryState.verifiedEmail ?? undefined,
              tokenIdentifier: persistedEntryState.tokenIdentifier ?? undefined,
              openCompanionOnboarding: persistedEntryState.accessMode === 'full' && !developmentSession,
            });
            return;
          }

          setScreen('campus_profile');
        },
        (error) => {
          const failure = toUserFacingError(error, {
            fallback: t('entry.profileLoadFailed'),
            language: i18n.resolvedLanguage,
          });
          setEmailError(failure.message);
          if (
            !clerkConfigured &&
            (failure.code === 'ACCOUNT_ALREADY_REGISTERED' ||
              failure.code === 'ACCOUNT_NOT_REGISTERED' ||
              (intent === 'register' && failure.code === 'REGISTRATION_SCHOOL_MISMATCH') ||
              (intent === 'register' && failure.code === 'REGISTRATION_EMAIL_UNAPPROVED'))
          ) {
            pendingRegistration.current = false;
            setTokenIdentifier(null);
            setVerifiedEmail(null);
            setProfile(null);
            localStorage.removeItem('ttown-beta-session-v1');
            setScreen(failure.code === 'ACCOUNT_NOT_REGISTERED' ? 'login' : 'register');
            return;
          }
          setScreen('entry_error');
        },
      );
    },
    [
      entryStateStatus,
      clerkConfigured,
      onRegisterVerified,
      registrationUniversity,
      previewGeneration,
      developmentSession,
      registry,
      onEnterGame,
      onResolveEntryState,
      profileEditRequested,
      publicVisitorRegistrationActive,
      rejectAuth,
      t,
      i18n.resolvedLanguage,
    ],
  );

  useEffect(() => {
    if (clerkConfigured || developmentSession || !previewGeneration || restoredLocalSession.current || profileEditRequested) return;
    restoredLocalSession.current = true;
    try { const saved=JSON.parse(localStorage.getItem('ttown-beta-session-v1') || 'null') as {generation:string;email:string;token:string}|null;
      if (saved?.generation === previewGeneration) void completeAuth(saved.email,saved.token);
      else localStorage.removeItem('ttown-beta-session-v1');
    } catch { localStorage.removeItem('ttown-beta-session-v1'); }
  }, [previewGeneration, completeAuth, profileEditRequested, developmentSession]);

  const restoredStarterToken = useRef<string | null>(null);
  useEffect(() => {
    if (clerkConfigured || !import.meta.env.DEV || !developmentSession || profileEditRequested ||
      restoredStarterToken.current === developmentSession.token) return;
    restoredStarterToken.current = developmentSession.token;
    void completeAuth(developmentSession.email, developmentSession.token, 'login');
  }, [developmentSession, completeAuth, profileEditRequested]);

  function acceptRegistrationEmail(email: string, invitedEmail = false) {
    if (invitedEmail) setRegistrationUniversity('');
    setRegistrationEmail(email);
    setEmailError('');
    setScreen('register');
  }

  useEffect(() => {
    // The local test session has no Clerk observer to restore identity after profile editing.
    if (clerkConfigured || !profileEditRequested || !profileToEdit || resumedProfileEdit.current)
      return;
    resumedProfileEdit.current = true;
    void completeAuth(profileToEdit.verifiedEmail, profileToEdit.tokenIdentifier);
  }, [clerkConfigured, completeAuth, profileEditRequested, profileToEdit]);

  async function saveProfile(nextProfile: CampusProfileRecord) {
    if (!onSaveCampusProfile || !onResolveEntryState) {
      throw new Error('Account setup is unavailable.');
    }
    entryRequests.current.invalidate();
    const isCurrent = entryRequests.current.checkpoint();
    await onSaveCampusProfile({
      tokenIdentifier: nextProfile.tokenIdentifier,
      verifiedEmail: nextProfile.verifiedEmail,
      homeUniversityId: nextProfile.homeUniversityId,
      nickname: nextProfile.nickname,
      avatar: nextProfile.avatar,
      portraitId: nextProfile.portraitId,
      portraitPresetId: nextProfile.portraitPresetId,
      portraitStorageId: nextProfile.portraitStorageId,
      profileRole: nextProfile.profileRole,
      staffRole: nextProfile.staffRole,
      gender: nextProfile.gender,
      stage: nextProfile.stage,
      schoolOrDepartment: nextProfile.schoolOrDepartment,
      residentialCollege: nextProfile.residentialCollege,
      major: nextProfile.major,
      academicField: nextProfile.academicField,
    });

    if (!isCurrent()) return;
    const nextState = await resolveAccountEntry({
      identity: {
        tokenIdentifier: nextProfile.tokenIdentifier,
        verifiedEmail: nextProfile.verifiedEmail,
      },
      intent: 'resume',
      clerkConfigured,
      register: onRegisterVerified,
      resolve: onResolveEntryState,
    });
    if (!isCurrent()) return;
    if (
      nextState.recommendedNextScreen !== 'game' ||
      nextState.accessMode !== 'full' ||
      !nextState.profile ||
      !nextState.campusId
    ) {
      throw new Error('Account admission could not be confirmed.');
    }
    setProfile(nextState.profile);
    onEnterGame({
      campusId: nextState.campusId,
      accessMode: nextState.accessMode,
      profile: nextState.profile,
      verifiedEmail: nextState.verifiedEmail ?? undefined,
      tokenIdentifier: nextState.tokenIdentifier ?? undefined,
      showWelcomeGroup: !profileEditRequested,
      openCompanionOnboarding: !profileEditRequested && nextState.accessMode === 'full',
    });
  }

  async function requestCampus() {
    if (campusRequesting) return;
    if (!tokenIdentifier || !verifiedEmail) {
      setCampusRequestError(t('entry.emailNotSupported'));
      return;
    }

    setCampusRequesting(true);
    try {
      await onRequestCampus?.({ tokenIdentifier, verifiedEmail });
      setCampusRequested(true);
      setCampusRequestError('');
    } catch (error) {
      setCampusRequestError(
        toUserFacingError(error, {
          fallback: t('entry.campusRequestFailed'),
          language: i18n.resolvedLanguage,
        }).message,
      );
    } finally {
      setCampusRequesting(false);
    }
  }

  const clerkSessionObserver = clerkConfigured ? (
    <ClerkSessionObserver
      onReady={completeAuth}
      onRejected={rejectAuth}
      allowWaitlist={allowWaitlist}
    />
  ) : null;

  const retryEntryState = () => {
    if (!verifiedEmail || !tokenIdentifier) {
      resetEntryState();
      return;
    }
    void completeAuth(verifiedEmail, tokenIdentifier);
  };

  if (screen === 'entry_loading' || screen === 'entry_error') {
    return (
      <EntryShell previewId={selectedPreview}>
        {clerkSessionObserver}
        <EntryStateStatusScreen
          error={screen === 'entry_error' ? emailError : ''}
          onRetry={retryEntryState}
          onBack={clerkConfigured ? undefined : resetEntryState}
          onUseAnotherEmail={clerkConfigured ? resetEntryState : undefined}
        />
      </EntryShell>
    );
  }

  if (screen === 'register_email_gate') {
    return (
      <EntryShell previewId={selectedPreview}>
        {clerkSessionObserver}
        <EmailGateScreen
          university={registrationUniversity}
          onUniversityChange={setRegistrationUniversity}
          allowWaitlist={allowWaitlist}
          applicationRequired={applicationRequired}
          error={emailError}
          onBack={resetEntryState}
          onAccepted={acceptRegistrationEmail}
          onRejected={() => setEmailError(t('entry.emailGateRejected'))}
          onClearError={() => setEmailError('')}
          onCheckEligibility={onCheckRegistrationEligibility}
        />
      </EntryShell>
    );
  }

  if (screen === 'beta_application') {
    return (
      <EntryShell previewId={selectedPreview}>
        {clerkSessionObserver}
        <BetaApplicationScreen
          onBack={() => setScreen('landing')}
          onSubmit={onSubmitBetaApplication}
          afterSubmit={betaApplicationAfterSubmit}
          initialEmail={verifiedEmail ?? ''}
          emailReadOnly
        />
      </EntryShell>
    );
  }

  if (screen === 'login' || screen === 'register' || screen === 'forgot_password') {
    return (
      <EntryShell previewId={selectedPreview}>
        {clerkSessionObserver}
        <AuthScreen


          onRegistrationStarted={() => {pendingRegistration.current=true;}}
          mode={screen}
          error={emailError}
          onBack={resetEntryState}
          onComplete={completeAuth}
          onSwitchMode={(mode, email) => startAuth(mode, email)}
          onClearError={() => setEmailError('')}
          registrationEmail={registrationEmail}
          university={registrationUniversity}
          onUniversityChange={setRegistrationUniversity}
          onUseAnotherEmail={resetEntryState}
          onForgotPassword={(email) => startAuth('forgot_password', email ?? registrationEmail)}
        />
      </EntryShell>
    );
  }

  if (screen === 'campus_profile') {
    return (
      <EntryShell previewId={selectedPreview}>
        {clerkSessionObserver}
        <CampusProfileScreen
          entryState={entryState}
          editing={profileEditRequested}
          onBack={
            profileEditRequested
              ? () => {
                  if (entryState.profile && entryState.campusId) {
                    onEnterGame({
                      campusId: entryState.campusId,
                      accessMode: entryState.accessMode,
                      profile: entryState.profile,
                    });
                  }
                }
              : clerkConfigured
                ? undefined
                : () => setScreen('landing')
          }
          onUpload={(bytes,crop) => {
            if (!onUploadPortrait || !tokenIdentifier || !verifiedEmail) throw new Error('Portrait uploads are unavailable.');
            return onUploadPortrait({tokenIdentifier,verifiedEmail,bytes,crop});
          }}
          onSave={saveProfile}
          onUseAnotherEmail={clerkConfigured ? resetEntryState : undefined}
        />
      </EntryShell>
    );
  }

  if (screen === 'waitlist' && verifiedEmail && tokenIdentifier) {
    const school=registry?.schools.find(s => s.schoolId === entryState.classification?.homeUniversityId);
    const waitingProps = {
      onDeleteAccount,
      ...activationWaitingState,
      onRetry: async () => { await completeAuth(verifiedEmail, tokenIdentifier); },
      email: verifiedEmail,
      schoolName: entryState.classification?.homeUniversityId === INVITED_GUEST_AFFILIATION_ID
        ? invitedGuestLabel(i18n.resolvedLanguage ?? 'en')
        : i18n.resolvedLanguage?.startsWith('zh') ? school?.nameZh ?? '' : school?.nameEn ?? '',
      onBack: resetEntryState,
      onRedeem: async (code: string) => {
        if (!onRedeemBetaCode) throw new Error('Account activation is unavailable.');
        const result = await onRedeemBetaCode({ tokenIdentifier, verifiedEmail, code });
        if (result.accepted) await completeAuth(verifiedEmail, tokenIdentifier);
        return result;
      },
    };
    return (
      <EntryShell previewId={selectedPreview}>
        {clerkSessionObserver}
        {clerkConfigured ? (
          <ClerkBetaWaitingScreen {...waitingProps} onSignedOut={resetEntryState} />
        ) : (
          <BetaWaitingScreen {...waitingProps} onSwitchAccount={() => signOutEntryAccount(resetEntryState)} />
        )}
      </EntryShell>
    );
  }

  if (screen === 'campus_not_ready') {
    return (
      <EntryShell previewId={selectedPreview}>
        {clerkSessionObserver}
        <CampusNotReadyScreen
          comingSoon={entryState.classification?.homeUniversityId === 'pku_town'}
          campusRequested={campusRequested}
          campusRequesting={campusRequesting}
          error={campusRequestError}
          onRequestCampus={() => void requestCampus()}
          onUseAnotherEmail={clerkConfigured ? resetEntryState : undefined}
        />
      </EntryShell>
    );
  }

  if (screen === 'beta_not_invited') {
    return (
      <EntryShell previewId={selectedPreview}>
        {clerkSessionObserver}
        <BetaNotInvitedScreen
          revoked={inviteStatus === 'revoked'}
          expired={inviteStatus === 'expired'}
          onApply={() => setScreen('beta_application')}
          onUseAnotherEmail={clerkConfigured ? resetEntryState : undefined}
        />
      </EntryShell>
    );
  }

  if (screen === 'waitlist') {
    return (
      <EntryShell>
        {clerkSessionObserver}
        {waitlistContent}
      </EntryShell>
    );
  }

  if (screen === 'email_not_supported') {
    return (
      <EntryShell previewId={selectedPreview}>
        {clerkSessionObserver}
        <EmailNotSupportedScreen
          email={rejectedEmail}
          onBack={resetEntryState}
          onUseAnotherEmail={clerkConfigured ? resetEntryState : undefined}
        />
      </EntryShell>
    );
  }

  if (screen === 'intro') {
    return (
      <>
        {clerkSessionObserver}
        <EntryIntro
          entrance={introEntrance}
          onRegister={() => {
            startAuth('register');
          }}
          onBack={() => setScreen('auth_choice')}
        />
      </>
    );
  }

  if (screen === 'auth_choice') {
    return (
      <EntryShell previewId={selectedPreview}>
        {clerkSessionObserver}
        <AuthChoiceScreen
          onLogin={() => startAuth('login')}
          onRegister={() => {
            setIntroEntrance(true);
            setScreen('intro');
          }}
          onBack={resetEntryState}
          onExplore={
            onEnterPublicVisitor && publicVisitorCampusIdForPreview(selectedPreview)
              ? () => {
                  const campusId = publicVisitorCampusIdForPreview(selectedPreview);
                  if (campusId) {
                    clearIntroProgress();
                    onEnterPublicVisitor(campusId);
                  }
                }
              : undefined
          }
        />
      </EntryShell>
    );
  }

  return (
    <EntryShell previewId={selectedPreview} rotating>
      {clerkSessionObserver}
      <LandingScreen onAuthenticate={() => setScreen('auth_choice')} />
    </EntryShell>
  );
}

export function EntryShell({
  children,
  previewId = DEFAULT_ENTRY_PREVIEW_ID,
  rotating = false,
}: {
  children: ReactNode;
  previewId?: EntryPreviewId;
  rotating?: boolean;
}) {
  return (
    <main className="entry-shell entry-shell-v11 relative min-h-screen overflow-x-hidden overflow-y-auto bg-[#253645] text-[#24140d] font-body">
      <EntryBackdrop previewId={previewId} rotating={rotating} />
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(255,249,220,0.04),rgba(36,20,13,0.18)_92%),linear-gradient(to_bottom,rgba(36,20,13,0.08),transparent_24%,rgba(36,20,13,0.2)_100%)]" />
      <div className="fixed inset-0 opacity-[0.07] entry-grid" />
      <div className="entry-shell-content relative z-10 flex min-h-screen flex-col px-3 py-3 sm:px-6 sm:py-5">
        <header className="entry-shell-header flex items-center justify-between gap-3 bg-[#24140d]/58 p-2 text-white shadow-[0_8px_24px_rgba(0,0,0,.28)] backdrop-blur-[2px] sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-0">
          <BrandMark />
          <LanguageSwitcher />
        </header>
        <div className="relative flex min-h-0 flex-1 flex-col pt-4 sm:pt-5">{children}</div>
      </div>
    </main>
  );
}

function EntryBackdrop({ previewId, rotating }: { previewId: EntryPreviewId; rotating: boolean }) {
  const [current, setCurrent] = useState(previewId);
  const [previous, setPrevious] = useState<EntryPreviewId | null>(null);
  useEffect(() => {
    setCurrent(previewId);
    setPrevious(null);
  }, [previewId]);
  useEffect(() => {
    if (!rotating) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let active = true;
    let timer = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      if (!document.hidden && !motion.matches)
        timer = window.setTimeout(() => void advance(), 8000);
    };
    const advance = async () => {
      const index = FIRST_BATCH_ENTRY_PREVIEW_IDS.findIndex((id) => id === current);
      const next =
        FIRST_BATCH_ENTRY_PREVIEW_IDS[(index + 1) % FIRST_BATCH_ENTRY_PREVIEW_IDS.length];
      const image = new Image();
      image.src = getEntryPreview(next).imagePath;
      try {
        await image.decode();
        if (active && !document.hidden && !motion.matches) {
          setPrevious(current);
          setCurrent(next);
        } else if (active) schedule();
      } catch {
        // Keep usable scenery if the next artwork is unavailable.
        if (active) schedule();
      }
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    motion.addEventListener('change', schedule);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
      motion.removeEventListener('change', schedule);
    };
  }, [current, rotating]);
  const preview = getEntryPreview(current);
  return (
    <div className="entry-backdrop" data-campus-scenery={current}>
      {previous && <img src={getEntryPreview(previous).imagePath} alt="" aria-hidden="true" />}
      <img
        key={current}
        src={preview.imagePath}
        alt=""
        aria-hidden="true"
        data-crossfade={previous !== null}
      />
      {rotating && <span className="entry-backdrop-name">{preview.label}</span>}
    </div>
  );
}

function BrandMark() {
  return (
    <div
      className="entry-brand-mark font-display text-4xl leading-none text-[#fff9dc] sm:text-5xl"
      style={{
        textShadow:
          '3px 0 0 #24140d,-3px 0 0 #24140d,0 3px 0 #24140d,0 -3px 0 #24140d,2px 2px 0 #24140d',
      }}
      aria-label="T-Town"
    >
      T-Town
    </div>
  );
}

function LandingScreen({ onAuthenticate }: { onAuthenticate: () => void }) {
  const { t } = useTranslation();

  return (
    <section className="entry-landing-screen flex min-h-0 flex-1 flex-col items-center justify-between gap-4 pb-2">
      <div className="entry-landing-primary flex min-h-[260px] flex-1 flex-col items-center justify-center gap-3 px-2 pb-4 pt-0 sm:min-h-[320px] sm:pb-6">
        <CampusCardButton label={t('entry.invitedEntry')} onEnter={onAuthenticate} />
      </div>
    </section>
  );
}

function CampusCardButton({ label, onEnter }: { label: string; onEnter: () => void }) {
  return (
    <button
      type="button"
      onClick={onEnter}
      aria-label={label}
      className="entry-primary-card group grid min-h-[44px] place-items-center gap-2 focus:outline-none focus:ring-4 focus:ring-[#f6d15d] focus:ring-offset-4 focus:ring-offset-transparent"
    >
      <span className="grid place-items-center gap-2 transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-[1.015] group-active:translate-y-0 group-active:scale-[.995]">
        <img
          src={entryAssetPath('campus-card.webp')}
          alt=""
          aria-hidden="true"
          className="entry-primary-card-image w-[min(40vw,160px)] max-w-[76vw] sm:w-[min(14vw,180px)]"
        />
        <span className="whitespace-nowrap border-[3px] border-[#24140d] bg-[#dca82a] px-3 py-1.5 text-[11px] font-black leading-none text-[#24140d] shadow-[0_3px_0_#24140d,0_10px_18px_rgba(0,0,0,.2)] sm:text-xs">
          {label}
        </span>
      </span>
    </button>
  );
}

export function AuthChoiceScreen({
  onLogin,
  onRegister,
  onExplore,
  onBack,
}: {
  onLogin: () => void;
  onRegister: () => void;
  onExplore?: () => void;
  onBack: () => void;
}) {
  const { i18n } = useTranslation();
  const copy = introCopy[i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh'];
  const [starting, setStarting] = useState(false);
  const startOperation = useRef<AbortController>();
  const card = useRef<HTMLDivElement>(null);
  const curtain = useRef<HTMLDivElement>(null);
  useEffect(() => () => startOperation.current?.abort(), []);

  const restoreChoice = () => {
    startOperation.current = undefined;
    card.current?.style.removeProperty('opacity');
    curtain.current?.style.removeProperty('opacity');
    setStarting(false);
  };

  const startIntro = async () => {
    if (startOperation.current) return;
    const operation = new AbortController();
    startOperation.current = operation;
    setStarting(true);
    try {
      // Give the optional warmup a bounded head start; Intro owns loading/retry.
      await prepareIntroOpening().catch(() => undefined);
      if (operation.signal.aborted) return;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      await fadeEntryElement(card.current!, 1, 0, reducedMotion ? 0 : 500, operation.signal);
      await fadeEntryElement(curtain.current!, 0, 1, reducedMotion ? 120 : 900, operation.signal);
      if (operation.signal.aborted || startOperation.current !== operation) return;
      onRegister();
    } catch {
      // An old or cancelled attempt must not reset a newer choice screen.
      if (operation.signal.aborted || startOperation.current !== operation) return;
      restoreChoice();
    }
  };

  return (
    <>
      <section className="mx-auto flex w-full max-w-[440px] flex-1 items-center justify-center px-2 pb-20">
        <div
          ref={card}
          aria-busy={starting}
          className="entry-auth-card entry-choice-card relative grid w-full gap-3 border-[4px] border-[#24140d] bg-[#2a1a12]/88 p-4 text-center text-[#fff9dc] shadow-[8px_8px_0_rgba(0,0,0,.44)] backdrop-blur-[2px]"
        >
          <button
            type="button"
            aria-label={copy.back}
            onClick={() => {
              startOperation.current?.abort();
              restoreChoice();
              onBack();
            }}
            className="entry-choice-back"
          >
            <span aria-hidden="true">←</span>
          </button>
          <h1 className="entry-choice-title mb-2 text-xl font-bold leading-relaxed text-[#f7ddab]">
            {copy.choiceTitle}
          </h1>
          <PixelButton tone="green" onClick={() => void startIntro()} disabled={starting}>
            {copy.firstTime}
          </PixelButton>
          <PixelButton tone="paper" onClick={onLogin} disabled={starting}>
            {copy.returning}
          </PixelButton>
          {onExplore && (
            <button
              type="button"
              onClick={onExplore}
              disabled={starting}
              className="min-h-[44px] text-sm underline decoration-[#f7ddab]/50 underline-offset-4"
            >
              {copy.explore}
            </button>
          )}
        </div>
      </section>
      <div
        ref={curtain}
        aria-hidden="true"
        data-testid="intro-entry-curtain"
        className="pointer-events-none fixed inset-0 z-[90] bg-[#171a18] opacity-0"
      />
    </>
  );
}

export function EmailGateScreen({
  university,
  onUniversityChange,
  allowWaitlist = false,
  applicationRequired = false,
  error,
  onBack,
  onAccepted,
  onRejected,
  onClearError,
  onCheckEligibility,
}: {
  university: RegistrationUniversityId | '';
  onUniversityChange: (id: RegistrationUniversityId | '') => void;
  error: string;
  onBack: () => void;
  onAccepted: (email: string, invitedEmail?: boolean) => void;
  onRejected: () => void;
  onClearError: () => void;
  onCheckEligibility?: RegistrationEligibilityResolver;
  allowWaitlist?: boolean;
  applicationRequired?: boolean;
}) {
  const registry = useSchoolRegistry();
  const { t, i18n } = useTranslation();
  const universityCopy = useUniversityCopy();
  const c = (zh: string, en: string) => i18n.resolvedLanguage?.startsWith('zh') ? zh : en;
  const [invitedEmail, setInvitedEmail] = useState(false);
  const [schoolError, setSchoolError] = useState<'required' | 'mismatch'>();
  const [email, setEmail] = useState('');
  const [checking, setChecking] = useState(false);
  const [eligibilityError, setEligibilityError] = useState('');
  const eligibilityVersion = useRef(0);

  function clearErrors() {
    eligibilityVersion.current += 1;
    setSchoolError(undefined);
    setEligibilityError('');
    onClearError();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checking) return;
    const selectionError = invitedEmail ? undefined : validateRegistrationUniversity(university, email, registry);
    setSchoolError(selectionError);
    if (selectionError) return;
    const result = resolveRegistrationEmailGate(email, invitedEmail || allowWaitlist, registry);
    if (!result.accepted) {
      if (invitedEmail) setEligibilityError(c('请输入有效的完整邮箱地址。', 'Enter a valid complete email address.'));
      else onRejected();
      return;
    }
    setEligibilityError('');
    const version = ++eligibilityVersion.current;
    setChecking(true);
    try {
      const serverResult = await onCheckEligibility?.(result.email);
      if (version !== eligibilityVersion.current) return;
      const eligible = serverResult
        ? matchesRegistrationEligibility(result.email, university, invitedEmail, serverResult)
        : !invitedEmail;
      if (!eligible) {
        if (invitedEmail) setEligibilityError(c('此邮箱暂无有效邀请，请联系作者。', 'This email has no active invitation. Contact the author.'));
        else if (allowWaitlist && classifyVerifiedEmail(result.email, registry).status !== 'supported')
          setEligibilityError(t('waitlist.closed'));
        else onRejected();
        return;
      }
      onAccepted(result.email, invitedEmail);
    } catch {
      if (version === eligibilityVersion.current) setEligibilityError(t('entry.registryUnavailable'));
    } finally {
      setChecking(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        void submit(event);
      }}
      className="mx-auto grid w-full max-w-3xl gap-3 border-[4px] border-[#24140d] bg-[#f8dfad]/95 p-2 shadow-[6px_6px_0_#5b3823] sm:border-[5px] sm:p-3 sm:shadow-[8px_8px_0_#5b3823]"
    >
      <div className="flex items-center justify-between gap-3 border-[4px] border-[#24140d] bg-[#fff0bd] p-3">
        <h1 className="text-xl font-black leading-tight sm:text-3xl">
          {t('entry.emailGateTitle')}
        </h1>
        <div className="flex flex-wrap gap-2">
          <PixelButton type="button" onClick={onBack}>
            {t('entry.back')}
          </PixelButton>
        </div>
      </div>
      <UniversityPicker
        value={university}
        disabled={checking}
        invitationOption={{
          selected: invitedEmail,
          onSelect: () => {
            setInvitedEmail(true);
            onUniversityChange('');
            clearErrors();
          },
        }}
        onChange={(id) => {
          setInvitedEmail(false);
          onUniversityChange(id);
          clearErrors();
        }}
        error={schoolError ? universityCopy[schoolError] : undefined}
      />
      <EntryInput
        label={invitedEmail ? c('邮箱', 'Email') : t('entry.email')}
        labelAction={invitedEmail ? undefined : <RegistrationEmailHelp email={email} university={university} />}
        type="email"
        inputMode="email"
        autoComplete="email"
        required
        value={email}
        onChange={(value) => {
          setEmail(value);
          clearErrors();
        }}
        invalid={Boolean(eligibilityError || error)}
      />
      {allowWaitlist && email.includes('@') && (
        <p className="m-0 text-sm font-bold text-[#65412a]" role="status">
          {t(
            classifyVerifiedEmail(email, registry).status === 'supported'
              ? applicationRequired
                ? 'waitlist.thuApprovalRoute'
                : 'waitlist.thuRoute'
              : 'waitlist.otherRoute',
          )}
        </p>
      )}
      {(eligibilityError || error) && (
        <p
          className="border-[3px] border-[#24140d] bg-[#a34036] p-2 text-xs font-black text-white"
          role="alert"
        >
          {eligibilityError || error}
        </p>
      )}
      <PixelButton type="submit" tone="green" disabled={checking} loading={checking}>
        {checking ? t('entry.working') : t('entry.continueToRegister')}
      </PixelButton>
    </form>
  );
}
const betaFeatureOptions: BetaFeatureInterest[] = [
  'npc_chat',
  'campus_governance',
  'social_square',
  'campus_world',
  'other',
];

export function BetaApplicationScreen({
  onBack,
  onSubmit,
  initialEmail = '',
  afterSubmit,
  emailReadOnly = true,
}: {
  onBack: () => void;
  onSubmit?: BetaApplicationSubmitter;
  initialEmail?: string;
  afterSubmit?: ReactNode;
  emailReadOnly?: true;
}) {
  const registry = useSchoolRegistry();
  const { t } = useTranslation();
  const email = initialEmail;
  const [departmentStage, setDepartmentStage] = useState('');
  const [wechatId, setWechatId] = useState('');
  const [motivation, setMotivation] = useState('');
  const [featureInterestOther, setFeatureInterestOther] = useState('');
  const [discoverySource, setDiscoverySource] = useState('');
  const [discoverySourceOther, setDiscoverySourceOther] = useState('');
  const [featureInterests, setFeatureInterests] = useState<BetaFeatureInterest[]>([]);
  const [participationIntent, setParticipationIntent] = useState<BetaParticipationIntent | ''>('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receiptId, setReceiptId] = useState('');
  const classification = useMemo(() => classifyVerifiedEmail(email, registry), [email, registry]);

  function toggleFeature(feature: BetaFeatureInterest) {
    setFeatureInterests((current) =>
      current.includes(feature)
        ? current.filter((candidate) => candidate !== feature)
        : [...current, feature],
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const prepared = prepareBetaApplicationSubmission(
      {
        email,
        departmentStage,
        wechatId,
        motivation,
        featureInterests,
        featureInterestOther,
        discoverySource,
        discoverySourceOther,
        participationIntent,
        privacyAccepted,
        website,
      },
      BETA_PRIVACY_CONSENT_VERSION,
    );
    if (!prepared.ok) {
      setError(t(prepared.error));
      return;
    }
    if (!onSubmit) {
      setError(t('entry.betaApplicationUnavailable'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const receipt = await onSubmit(prepared.application);
      setReceiptId(receipt.receiptId);
    } catch (submissionError) {
      setError(betaApplicationErrorMessage(submissionError, t));
    } finally {
      setSubmitting(false);
    }
  }

  if (receiptId) {
    return (
      <section className="text-[#24140d] mx-auto grid w-full max-w-3xl gap-3 border-[4px] border-[#24140d] bg-[#f8dfad]/95 p-3 shadow-[6px_6px_0_#5b3823] sm:border-[5px] sm:p-4 sm:shadow-[8px_8px_0_#5b3823]">
        <div className="border-[4px] border-[#24140d] bg-[#fff0bd] p-4 text-center">
          <h1 className="m-0 text-2xl font-black sm:text-3xl">
            {t('entry.betaApplicationReceivedTitle')}
          </h1>
          <p className="mt-3 text-sm font-black leading-relaxed text-[#65412a]">
            {t('entry.betaApplicationReceivedBody')}
          </p>
          <p className="mt-3 break-all border-[3px] border-[#24140d] bg-[#fff9dc] p-2 font-system text-xs font-bold">
            {t('entry.betaApplicationReceipt', { receiptId })}
          </p>
        </div>
        {afterSubmit}
        <PixelButton tone="paper" onClick={onBack}>
          {t('entry.back')}
        </PixelButton>
      </section>
    );
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="text-[#24140d] mx-auto grid w-full max-w-4xl gap-3 border-[4px] border-[#24140d] bg-[#f8dfad]/95 p-2 shadow-[6px_6px_0_#5b3823] sm:border-[5px] sm:p-3 sm:shadow-[8px_8px_0_#5b3823]"
    >
      <div className="grid gap-3 border-[4px] border-[#24140d] bg-[#fff0bd] p-3 sm:flex sm:items-start sm:justify-between">
        <div>
          <h1 className="m-0 text-xl font-black sm:text-3xl">{t('entry.applyBetaTitle')}</h1>
          <p className="mb-0 mt-2 text-xs font-black leading-relaxed text-[#65412a]">
            {t('entry.applyBetaBody')}
          </p>
        </div>
        <PixelButton type="button" onClick={onBack}>
          {t('entry.back')}
        </PixelButton>
      </div>

      <div className="grid gap-3 border-[4px] border-[#24140d] bg-[#fff9dc] p-3 md:grid-cols-2">
        <EntryInput
          label={t('entry.betaApplicationEmail')}
          value={email}
          onChange={() => undefined}
          type="email"
          autoComplete="email"
          readOnly={emailReadOnly}
          required
          invalid={Boolean(email) && classification.status !== 'supported'}
          description={t('entry.betaApplicationEmailHint')}
        />
        <div className="grid content-start gap-1 text-xs font-black">
          <span>{t('entry.betaApplicationUniversity')}</span>
          <div className="min-h-[52px] border-4 border-[#24140d] bg-[#fff0bd] p-3 font-system text-sm font-bold">
            {classification.campusId === 'thu_town'
              ? 'THU-Town'
              : classification.campusId === 'pku_town'
                ? 'PKU-Town'
                : t('entry.betaApplicationUniversityPending')}
          </div>
        </div>
        <EntryInput
          label={t('entry.betaApplicationWechat')}
          value={wechatId}
          onChange={setWechatId}
          required
          maxLength={80}
          description={t('entry.betaApplicationWechatHint')}
        />
        <EntryInput
          label={t('entry.betaApplicationDepartmentStage')}
          value={departmentStage}
          onChange={setDepartmentStage}
          maxLength={80}
        />
        <label className="grid gap-1 text-xs font-black md:col-span-2">
          {t('entry.betaApplicationMotivation')}
          <textarea
            value={motivation}
            onChange={(event) => setMotivation(event.target.value)}
            rows={3}
            maxLength={500}
            className="w-full border-4 border-[#24140d] bg-[#fff9dc] p-3 font-system text-sm font-bold outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a]"
          />
          <span className="text-right text-[10px] text-[#65412a]">{motivation.length} / 500</span>
        </label>
        <fieldset className="grid gap-2 border-4 border-[#24140d] bg-[#fff0bd] p-3 md:col-span-2">
          <legend className="px-2 text-xs font-black">{t('entry.betaApplicationFeatures')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {betaFeatureOptions.map((feature) => (
              <label
                key={feature}
                className="flex min-h-[44px] items-center gap-2 font-system text-sm font-bold"
              >
                <input
                  type="checkbox"
                  checked={featureInterests.includes(feature)}
                  onChange={() => toggleFeature(feature)}
                  className="h-5 w-5 border-[#24140d] text-[#2f7d4f] focus:ring-[#dca82a]"
                />
                {t(`entry.betaFeatures.${feature}`)}
              </label>
            ))}
          </div>
        </fieldset>
        {featureInterests.includes('other') && (
          <div className="md:col-span-2">
            <EntryInput
              label={t('entry.betaApplicationFeatureOther')}
              value={featureInterestOther}
              onChange={setFeatureInterestOther}
              maxLength={200}
            />
          </div>
        )}
        <label className="grid gap-1 text-xs font-black md:col-span-2">
          {t('entry.betaApplicationDiscoverySource')}
          <select
            value={discoverySource}
            onChange={(event) => setDiscoverySource(event.target.value)}
            className="min-h-[48px] w-full border-4 border-[#24140d] bg-[#fff9dc] p-2 font-system text-sm font-bold"
          >
            <option value="">{t('entry.betaDiscoverySources.unselected')}</option>
            {(
              ['friend', 'wechat_group', 'moments', 'xiaohongshu', 'offline', 'other'] as const
            ).map((source) => (
              <option key={source} value={source}>
                {t(`entry.betaDiscoverySources.${source}`)}
              </option>
            ))}
          </select>
        </label>
        {discoverySource === 'other' && (
          <div className="md:col-span-2">
            <EntryInput
              label={t('entry.betaApplicationDiscoveryOther')}
              value={discoverySourceOther}
              onChange={setDiscoverySourceOther}
              maxLength={120}
            />
          </div>
        )}
        <fieldset className="grid gap-2 border-4 border-[#24140d] bg-[#fff0bd] p-3 md:col-span-2">
          <legend className="px-2 text-xs font-black">
            {t('entry.betaApplicationParticipationIntent')}
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(['yes', 'unsure'] as const).map((intent) => (
              <label
                key={intent}
                className="flex min-h-[44px] items-center gap-2 font-system text-sm font-bold"
              >
                <input
                  type="radio"
                  name="participationIntent"
                  value={intent}
                  checked={participationIntent === intent}
                  onChange={() => setParticipationIntent(intent)}
                  required
                  className="h-5 w-5 border-[#24140d] text-[#2f7d4f] focus:ring-[#dca82a]"
                />
                {t(`entry.betaParticipationIntent.${intent}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid content-start gap-2 text-xs font-black md:col-span-2">
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={privacyAccepted}
              onChange={(event) => setPrivacyAccepted(event.target.checked)}
              required
              className="mt-0.5 h-5 w-5 shrink-0 border-[#24140d] text-[#2f7d4f] focus:ring-[#dca82a]"
            />
            <span>
              {t('entry.betaApplicationPrivacyConsent')}{' '}
              <a
                className="text-[#176c91] underline"
                href={`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}beta-privacy.html`}
                target="_blank"
                rel="noreferrer"
              >
                {t('profile.betaPrivacyLink')}
              </a>
            </span>
          </label>
        </div>
        <label
          className="absolute left-[-10000px] top-auto h-px w-px overflow-hidden"
          aria-hidden="true"
        >
          Website
          <input
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
            autoComplete="off"
            tabIndex={-1}
          />
        </label>
      </div>
      {error ? (
        <p
          className="m-0 border-[3px] border-[#24140d] bg-[#a34036] p-2 text-xs font-black text-white"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      <PixelButton
        type="submit"
        tone="green"
        disabled={submitting}
        loading={submitting}
        testId="entry-beta-submit"
      >
        {submitting ? t('entry.working') : t('entry.betaApplicationSubmit')}
      </PixelButton>
    </form>
  );
}

function betaApplicationErrorMessage(
  error: unknown,
  t: (key: string, options?: Record<string, unknown>) => string,
) {
  if (error instanceof BetaApplicationSubmissionError && error.reason === 'closed') {
    return t('entry.betaApplicationsClosed');
  }
  if (error instanceof BetaApplicationSubmissionError && error.reason === 'rate_limited') {
    return t('entry.betaApplicationRateLimited');
  }
  return t('entry.betaApplicationFailed');
}

function AuthScreen({
  mode,
  error,
  onBack,
  onComplete,
  registrationEmail,
  university,
  onUniversityChange,
  onUseAnotherEmail,
  onForgotPassword,
  onSwitchMode,
  onClearError,


  onRegistrationStarted,
}: {


  onRegistrationStarted: () => void;
  mode: 'login' | 'register' | 'forgot_password';
  error: string;
  onBack: () => void;
  onComplete: (
    email: string,
    authTokenIdentifier?: string,
    intent?: AccountEntryIntent,
  ) => Promise<void> | void;
  onSwitchMode: (mode: 'login' | 'register', email: string) => void;
  onClearError: () => void;
  registrationEmail: string;
  university: RegistrationUniversityId | '';
  onUniversityChange: (id: RegistrationUniversityId) => void;
  onUseAnotherEmail: () => void;
  onForgotPassword: (email?: string) => void;
}) {
  const clerkConfigured = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);

  if (clerkConfigured) {
    return (
      <ClerkCustomAuthScreen


        onRegistrationStarted={onRegistrationStarted}
        mode={mode}
        externalError={error}
        onBack={onBack}
        registrationEmail={registrationEmail}
        registrationUniversity={university}
        onUseAnotherEmail={onUseAnotherEmail}
        onForgotPassword={onForgotPassword}
        onSwitchMode={onSwitchMode}
      />
    );
  }

  return (
    <DemoAuthScreen
      key={`${mode}:${registrationEmail}`}


      onRegistrationStarted={onRegistrationStarted}
      university={university}
      onUniversityChange={onUniversityChange}
      mode={mode}
      error={error}
      onBack={onBack}
      onComplete={onComplete}
      registrationEmail={registrationEmail}
      onSwitchMode={onSwitchMode}
      onClearError={onClearError}
    />
  );
}

function DemoAuthScreen({


  onRegistrationStarted,
  university,
  onUniversityChange,
  mode,
  error,
  onBack,
  onComplete,
  registrationEmail,
  onSwitchMode,
  onClearError,
}: {


  onRegistrationStarted: () => void;
  university: RegistrationUniversityId | '';
  onUniversityChange: (id: RegistrationUniversityId) => void;
  mode: 'login' | 'register' | 'forgot_password';
  error: string;
  onBack: () => void;
  onComplete: (
    email: string,
    authTokenIdentifier?: string,
    intent?: AccountEntryIntent,
  ) => Promise<void> | void;
  registrationEmail: string;
  onSwitchMode: (mode: 'login' | 'register', email: string) => void;
  onClearError: () => void;
}) {
  const registry = useSchoolRegistry();
  const { t } = useTranslation();
  const universityCopy = useUniversityCopy();
  const [schoolError, setSchoolError] = useState<'required' | 'mismatch'>();
  const [email, setEmail] = useState(registrationEmail || demoSupportedEmail);
  const [submitting, setSubmitting] = useState(false);
  const isRegister = mode === 'register';
  const isForgotPassword = mode === 'forgot_password';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isForgotPassword || submitting) return;

    if (isRegister) {
      const selectionError = validateRegistrationUniversity(university, email, registry);
      setSchoolError(selectionError);
      if (selectionError) return;
      if (!resolveRegistrationEmailGate(email, false, registry).accepted) {
        setSchoolError('mismatch');
        return;
      }
    }
    setSubmitting(true);
    try {
      if (isRegister) onRegistrationStarted();
      await onComplete(email, getDemoAuthTokenIdentifier(email), isRegister ? 'register' : 'login');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        void submit(event);
      }}
      className="mx-auto grid w-full max-w-3xl gap-3 border-[4px] border-[#24140d] bg-[#f8dfad]/95 p-2 shadow-[6px_6px_0_#5b3823] sm:border-[5px] sm:p-3 sm:shadow-[8px_8px_0_#5b3823]"
    >
      <AuthHeader
        title={
          isForgotPassword
            ? t('entry.forgotPassword')
            : isRegister
              ? t('entry.register')
              : t('entry.login')
        }
        onBack={onBack}
      />
      {isRegister && (
        <UniversityPicker
          value={university}
          onChange={(id) => {
            onUniversityChange(id);
            setSchoolError(undefined);
          }}
          error={schoolError ? universityCopy[schoolError] : undefined}
        />
      )}
      <EntryInput
        label={t('entry.email')}
        labelAction={
          isRegister ? <RegistrationEmailHelp email={email} university={university} /> : undefined
        }
        value={email}
        onChange={(value) => {
          setEmail(value);
          setSchoolError(undefined);
          onClearError();
        }}
        required
        type="email"
        inputMode="email"
        autoComplete="email"
        invalid={Boolean(error)}
      />
      {!isForgotPassword && (
        <EntryInput
          label={t('entry.password')}
          value="campus-demo"
          onChange={() => {}}
          type="password"
          autoComplete={isRegister ? 'new-password' : 'current-password'}
        />
      )}
      {isRegister && (
        <EntryInput label={t('entry.verificationCode')} value="123456" onChange={() => {}} />
      )}
      {error && (
        <p
          className="border-[3px] border-[#24140d] bg-[#a34036] p-2 text-xs font-black text-white"
          role="alert"
        >
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!isForgotPassword && (
          <PixelButton type="submit" tone="green" disabled={submitting} loading={submitting}>
            {submitting
              ? t('entry.working')
              : isRegister
                ? t('entry.createAccount')
                : t('entry.login')}
          </PixelButton>
        )}
        {!isForgotPassword && !isRegister && demoSupportedEmail && (
          <PixelButton type="button" tone="amber" onClick={() => setEmail(demoSupportedEmail)}>
            {t('entry.demoSupported')}
          </PixelButton>
        )}
        {!isForgotPassword && (
          <PixelButton
            type="button"
            tone="paper"
            disabled={submitting}
            onClick={() => onSwitchMode(isRegister ? 'login' : 'register', email)}
          >
            {isRegister ? t('entry.goToLogin') : t('entry.goToRegistration')}
          </PixelButton>
        )}
      </div>
    </form>
  );
}

type AuthPhase = 'credentials' | 'email_code' | 'second_factor_code' | 'reset_code';

type ClerkCustomAuthProps = {


  onRegistrationStarted?: () => void;
  mode: 'login' | 'register' | 'forgot_password';
  externalError: string;
  onBack: () => void;
  registrationEmail: string;
  registrationUniversity?: RegistrationUniversityId | '';
  onUseAnotherEmail?: () => void;
  onForgotPassword: (email?: string) => void;
  onSwitchMode?: (mode: 'login' | 'register', email: string) => void;
};

function ClerkCustomAuthScreen(props: ClerkCustomAuthProps) {
  const signUpState = useSignUp();
  const signInState = useSignIn();
  return (
    <ClerkAuthForm
      key={`${props.mode}:${props.registrationEmail}`}
      {...props}
      signUpState={signUpState}
      signInState={signInState}
    />
  );
}

// Resource injection keeps local UI verification on the same form as production.
export function ClerkAuthForm({
  mode,
  externalError,
  onBack,
  registrationEmail,
  registrationUniversity,
  onUseAnotherEmail,
  onForgotPassword,
  onSwitchMode,


  onRegistrationStarted,
  signUpState,
  signInState,
}: ClerkCustomAuthProps & {
  signUpState: ReturnType<typeof useSignUp>;
  signInState: ReturnType<typeof useSignIn>;
}) {
  const registry = useSchoolRegistry();
  const { t } = useTranslation();
  const universityCopy = useUniversityCopy();
  const selectedUniversity =
    getRegistrationUniversity(registrationUniversity) ??
    registrationUniversityForIdentity(
      classifyVerifiedEmail(registrationEmail, registry).homeUniversityId,
    );
  const [phase, setPhase] = useState<AuthPhase>('credentials');
  const [email, setEmail] = useState(registrationEmail);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendDeadline, setResendDeadline] = useState(0);
  const [clockNow, setClockNow] = useState(Date.now);
  const operationPending = useRef(false);
  const obscuredAttempt = useRef(false);
  const flowVersion = useRef(0);
  const resendRemaining = getEmailResendRemaining(resendDeadline, clockNow);

  function startResendCooldown(seconds = EMAIL_RESEND_COOLDOWN_SECONDS) {
    const now = Date.now();
    setClockNow(now);
    setResendDeadline(now + seconds * 1000);
  }

  useEffect(() => {
    if (!resendDeadline) return;
    const tick = () => {
      const now = Date.now();
      setClockNow(now);
      if (now >= resendDeadline) setResendDeadline(0);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [resendDeadline]);
  const isRegister = mode === 'register';
  const isForgotPassword = mode === 'forgot_password';
  const title = isForgotPassword
    ? t('entry.forgotPassword')
    : isRegister
      ? t('entry.register')
      : t('entry.login');

  useEffect(() => {
    setPhase('credentials');
    setEmail(registrationEmail);
    setPassword('');
    setCode('');
    setNewPassword('');
    setFormError('');
    setStatusMessage('');
    setResending(false);
    setResendDeadline(0);
    setSubmitting(false);
    operationPending.current = false;
    obscuredAttempt.current = false;
    flowVersion.current += 1;
    return () => {
      flowVersion.current += 1;
    };
  }, [mode, registrationEmail]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (operationPending.current) return;
    const passwordIssue = getNewPasswordLengthIssue({ mode, phase, password, newPassword });
    if (passwordIssue) {
      setFormError(t('entry.passwordTooShortCount', passwordIssue));
      setStatusMessage('');
      return;
    }
    operationPending.current = true;
    const version = flowVersion.current;
    setSubmitting(true);
    setFormError('');
    setStatusMessage('');

    try {
      if (obscuredAttempt.current) throw new Error('Verification unavailable.');
      if (mode === 'register') {
        await submitRegister(version);
      } else if (mode === 'login') {
        await submitLogin(version);
      } else {
        await submitForgotPassword(version);
      }
    } catch (error) {
      if (version !== flowVersion.current) return;
      const obscuredTransition = getObscuredIdentifierTransition(mode, phase, error);
      if (obscuredTransition) {
        obscuredAttempt.current = true;
        startResendCooldown();
        setPhase(obscuredTransition.phase);
        setStatusMessage(t('entry.resetCodeSent'));
        return;
      }
      setFormError(
        getClerkErrorMessage(
          error,
          t('entry.authError'),
          (key) => t(key),
          mode === 'login' && phase === 'credentials',
        ),
      );
    } finally {
      if (version === flowVersion.current) {
        operationPending.current = false;
        setSubmitting(false);
      }
    }
  }

  async function resendCode() {
    if (
      phase === 'credentials' ||
      operationPending.current ||
      getEmailResendRemaining(resendDeadline, Date.now()) > 0
    )
      return;
    operationPending.current = true;
    const version = flowVersion.current;
    setResending(true);
    setFormError('');
    setStatusMessage('');
    try {
      // Keep password-reset account-enumeration protection: an obscured initial
      // outcome must not reuse a previous Clerk attempt for another address.
      if (!obscuredAttempt.current) {
        if (mode === 'register') {
          if (!signUpState.isLoaded) throw new Error('Auth unavailable.');
          await resendEmailCode({ kind: 'sign_up', signUp: signUpState.signUp });
        } else {
          if (!signInState.isLoaded) throw new Error('Auth unavailable.');
          await resendEmailCode({
            kind:
              phase === 'reset_code'
                ? 'password_reset'
                : phase === 'second_factor_code'
                  ? 'second_factor'
                  : 'first_factor',
            signIn: signInState.signIn,
          });
        }
      }
      if (version !== flowVersion.current) return;
      setCode('');
      startResendCooldown();
      setStatusMessage(t('entry.codeResent'));
    } catch (error) {
      if (version !== flowVersion.current) return;
      const retrySeconds = getClerkRateLimitSeconds(error);
      if (retrySeconds !== null) {
        startResendCooldown(retrySeconds);
        setFormError(t('entry.resendRateLimited'));
      } else {
        setFormError(t('entry.resendFailed'));
      }
    } finally {
      if (version === flowVersion.current) {
        operationPending.current = false;
        setResending(false);
      }
    }
  }

  async function submitRegister(version: number) {
    if (!signUpState.isLoaded) {
      throw new Error(t('entry.authLoading'));
    }

    if (phase === 'credentials') {
      await beginSignUp(signUpState.signUp, { email, password });
      if (version !== flowVersion.current) return;
      startResendCooldown();
      setPhase('email_code');
      setStatusMessage(t('entry.verificationSent'));
      return;
    }

    const result = await completeSignUp(signUpState.signUp, { code });
    if (version !== flowVersion.current) return;
    if (result.kind === 'complete') {
      onRegistrationStarted?.();
      setStatusMessage(t('entry.sessionStarting'));
      await signUpState.setActive({ session: result.sessionId });
    }
  }

  async function submitLogin(version: number) {
    if (!signInState.isLoaded) {
      throw new Error(t('entry.authLoading'));
    }

    if (phase === 'credentials') {
      const result = await beginSignIn(signInState.signIn, { email, password });
      if (version !== flowVersion.current) return;
      if (result.kind === 'complete') {
        setStatusMessage(t('entry.sessionStarting'));
        await signInState.setActive({ session: result.sessionId });
        return;
      }

      if (result.kind === 'requires_password_reset') {
        await beginForgotPassword(signInState.signIn, { email });
        if (version !== flowVersion.current) return;
        startResendCooldown();
        setPhase('reset_code');
        setStatusMessage(t('entry.resetCodeSent'));
        return;
      }

      startResendCooldown();
      setPhase(
        result.kind === 'awaiting_second_factor_email_code' ? 'second_factor_code' : 'email_code',
      );
      setStatusMessage(t('entry.signInCodeSent'));
      return;
    }

    if (phase === 'email_code' || phase === 'second_factor_code') {
      const result = await completeSignInEmailCode(signInState.signIn, {
        code,
        factor: phase === 'second_factor_code' ? 'second' : 'first',
      });
      if (version !== flowVersion.current) return;
      if (result.kind === 'complete') {
        setStatusMessage(t('entry.sessionStarting'));
        await signInState.setActive({ session: result.sessionId });
      }
      return;
    }

    const result = await completeForgotPassword(signInState.signIn, {
      code,
      password: newPassword,
    });
    if (version !== flowVersion.current) return;
    if (result.kind === 'complete') {
      setStatusMessage(t('entry.sessionStarting'));
      await signInState.setActive({ session: result.sessionId });
    }
  }

  async function submitForgotPassword(version: number) {
    if (!signInState.isLoaded) {
      throw new Error(t('entry.authLoading'));
    }

    if (phase === 'credentials') {
      await beginForgotPassword(signInState.signIn, { email });
      if (version !== flowVersion.current) return;
      startResendCooldown();
      setPhase('reset_code');
      setStatusMessage(t('entry.resetCodeSent'));
      return;
    }

    const result = await completeForgotPassword(signInState.signIn, {
      code,
      password: newPassword,
    });
    if (version !== flowVersion.current) return;
    if (result.kind === 'complete') {
      setStatusMessage(t('entry.sessionStarting'));
      await signInState.setActive({ session: result.sessionId });
    }
  }

  return (
    <form
      onSubmit={(event) => {
        void submit(event);
      }}
      className="mx-auto grid w-full max-w-3xl gap-3 border-[4px] border-[#24140d] bg-[#f8dfad]/95 p-2 shadow-[6px_6px_0_#5b3823] sm:border-[5px] sm:p-3 sm:shadow-[8px_8px_0_#5b3823]"
    >
      <AuthHeader title={title} onBack={onBack} onUseAnotherEmail={onUseAnotherEmail} />
      {isRegister && selectedUniversity && (
        <EntryInput
          label={universityCopy.label}
          value={selectedUniversity[universityCopy.locale]}
          onChange={() => {}}
          readOnly
        />
      )}
      <div className="grid gap-3 border-[4px] border-[#24140d] bg-[#fff9dc] p-3">
        {phase === 'credentials' && (
          <>
            <EntryInput
              label={isRegister && !selectedUniversity
                ? universityCopy.locale === 'zh' ? '邮箱' : 'Email' : t('entry.email')}
              value={email}
              onChange={setEmail}
              type="email"
              autoComplete="email"
              readOnly={isRegister}
              required
              invalid={Boolean(externalError || formError)}
            />
            {!isForgotPassword && (
              <EntryPasswordInput
                key={mode}
                label={t('entry.password')}
                value={password}
                onChange={(value) => {
                  setPassword(value);
                  setFormError('');
                }}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                showGuidance={isRegister}
                invalid={Boolean(formError)}
              />
            )}
            {isRegister && (
              <div
                id="clerk-captcha"
                className="min-h-[65px]"
                aria-label={t('entry.botProtection')}
              />
            )}
          </>
        )}
        {(phase === 'email_code' || phase === 'second_factor_code') && (
          <>
            <p className="text-xs font-black text-[#65412a]">{t('entry.codeSentTo', { email })}</p>
            <EntryInput
              label={t('entry.verificationCode')}
              value={code}
              onChange={setCode}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              invalid={Boolean(formError)}
            />
          </>
        )}
        {phase === 'reset_code' && (
          <>
            <p className="text-xs font-black text-[#65412a]">
              {t('entry.resetCodeSentTo', { email })}
            </p>
            <EntryInput
              label={t('entry.verificationCode')}
              value={code}
              onChange={setCode}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              invalid={Boolean(formError)}
            />
            <EntryPasswordInput
              label={t('entry.newPassword')}
              value={newPassword}
              onChange={(value) => {
                setNewPassword(value);
                setFormError('');
              }}
              autoComplete="new-password"
              showGuidance
              invalid={Boolean(formError)}
            />
          </>
        )}
        {phase !== 'credentials' && (
          <div className="grid gap-2 border-t-2 border-[#65412a]/25 pt-3">
            <p className="text-xs leading-relaxed text-[#65412a]">{t('entry.resendHint')}</p>
            <div>
              <PixelButton
                type="button"
                tone="paper"
                onClick={() => void resendCode()}
                disabled={submitting || resending || resendRemaining > 0}
                loading={resending}
              >
                {resending
                  ? t('entry.resendingCode')
                  : resendRemaining > 0
                    ? t('entry.resendCodeCountdown', { seconds: resendRemaining })
                    : t('entry.resendCode')}
              </PixelButton>
            </div>
          </div>
        )}
      </div>
      {(externalError || formError) && (
        <p
          className="border-[3px] border-[#24140d] bg-[#a34036] p-2 text-xs font-black text-white"
          role="alert"
        >
          {formError || externalError}
        </p>
      )}
      {statusMessage && (
        <p
          className="border-[3px] border-[#24140d] bg-[#fff0bd] p-2 text-xs font-black text-[#65412a]"
          role="status"
          aria-live="polite"
        >
          {statusMessage}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <PixelButton
          type="submit"
          tone="green"
          disabled={submitting || resending}
          loading={submitting}
        >
          {submitting ? t('entry.working') : authSubmitLabel(mode, phase, t)}
        </PixelButton>
        {mode === 'login' && phase === 'credentials' && (
          <PixelButton type="button" tone="paper" onClick={() => onForgotPassword(email)}>
            {t('entry.forgotPassword')}
          </PixelButton>
        )}
        {mode !== 'forgot_password' && onSwitchMode && (
          <PixelButton
            type="button"
            tone="paper"
            disabled={submitting || resending}
            onClick={() => onSwitchMode(isRegister ? 'login' : 'register', email)}
          >
            {isRegister ? t('entry.goToLogin') : t('entry.goToRegistration')}
          </PixelButton>
        )}
      </div>
    </form>
  );
}
function authSubmitLabel(
  mode: 'login' | 'register' | 'forgot_password',
  phase: AuthPhase,
  t: (key: string) => string,
) {
  if (phase === 'email_code' || phase === 'second_factor_code') {
    return t('entry.verifyCode');
  }

  if (phase === 'reset_code') {
    return t('entry.resetPassword');
  }

  if (mode === 'register') {
    return t('entry.createAccount');
  }

  if (mode === 'forgot_password') {
    return t('entry.sendResetCode');
  }

  return t('entry.login');
}

function AuthHeader({
  title,
  onBack,
  onUseAnotherEmail,
}: {
  title: string;
  onBack: () => void;
  onUseAnotherEmail?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="grid gap-3 border-[4px] border-[#24140d] bg-[#fff0bd] p-3 sm:flex sm:items-center sm:justify-between">
      <h1 className="text-2xl font-black leading-tight sm:text-3xl">{title}</h1>
      <div className="flex flex-wrap gap-2">
        <PixelButton type="button" onClick={onBack}>
          {t('entry.back')}
        </PixelButton>
        {onUseAnotherEmail && <ClerkSignOutButton onSignedOut={onUseAnotherEmail} />}
      </div>
    </div>
  );
}

function ClerkSessionObserver({
  allowWaitlist = false,
  onReady,
  onRejected,
}: {
  allowWaitlist?: boolean;
  onReady: (email: string, authTokenIdentifier?: string) => Promise<void> | void;
  onRejected: (email?: string) => void;
}) {
  const registry = useSchoolRegistry();
  const { user } = useUser();

  useEffect(() => {
    const session = resolveClerkEntrySession(user, allowWaitlist, registry);
    if (session.status === 'ready') {
      void onReady(session.email, session.tokenIdentifier);
    }

    if (session.status === 'rejected') {
      onRejected(session.email);
    }
  }, [allowWaitlist, onReady, onRejected, user, registry]);

  return null;
}

function EntryStateStatusScreen({
  error,
  onRetry,
  onBack,
  onUseAnotherEmail,
}: {
  error: string;
  onRetry: () => void;
  onBack?: () => void;
  onUseAnotherEmail?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <section className="mx-auto flex w-full max-w-[560px] flex-1 items-center justify-center px-2 pb-20">
      <div className="grid w-full gap-3 border-[4px] border-[#24140d] bg-[#fff9dc]/95 p-4 text-center shadow-[8px_8px_0_#5b3823]">
        <p
          className={`border-[3px] border-[#24140d] p-3 text-sm font-black ${
            error ? 'bg-[#a34036] text-white' : 'bg-[#fff0bd] text-[#65412a]'
          }`}
          role={error ? 'alert' : 'status'}
        >
          {error || t('entry.working')}
        </p>
        {error && (
          <div className="flex flex-wrap justify-center gap-2">
            <PixelButton type="button" tone="green" onClick={onRetry}>
              {t('entry.retry')}
            </PixelButton>
            {onBack && (
              <PixelButton type="button" tone="paper" onClick={onBack}>
                {t('entry.back')}
              </PixelButton>
            )}
            {onUseAnotherEmail && <ClerkSignOutButton onSignedOut={onUseAnotherEmail} />}
          </div>
        )}
      </div>
    </section>
  );
}

function CampusProfileScreen({ entryState, editing, onBack, onSave, onUpload, onUseAnotherEmail }: {
  entryState: CampusEntryState;
  editing: boolean;
  onBack?: () => void;
  onSave: (profile: CampusProfileRecord) => Promise<void> | void;
  onUseAnotherEmail?: () => void;
  onUpload: (bytes: ArrayBuffer, crop: { x: number; y: number; size: number }) => Promise<{ portraitStorageId: string; portraitUrl: string }>;
}) {
  const { i18n } = useTranslation();
  const registry = useSchoolRegistry();
  const school = registry?.schools.find((s) => s.schoolId === entryState.classification?.homeUniversityId);
  const schoolName = entryState.classification?.homeUniversityId === INVITED_GUEST_AFFILIATION_ID
    ? invitedGuestLabel(i18n.resolvedLanguage ?? 'en')
    : i18n.resolvedLanguage?.startsWith('zh') ? school?.nameZh ?? '' : school?.nameEn ?? '';
  const formProps = {
    initial: entryState.profile ? { ...entryState.profile, profileRole: entryState.profile.profileRole ?? (entryState.profile.stage === 'staff' ? 'faculty_staff' as const : entryState.profile.stage === 'alumni' ? 'alumni' as const : 'student' as const) } : undefined,
    email: entryState.verifiedEmail ?? '', schoolName, editing, onBack, onUpload,
    onSave: async (fields: CharacterProfileFields) => {
      if (!entryState.tokenIdentifier || !entryState.verifiedEmail || !entryState.classification?.homeUniversityId)
        throw new Error('Verified identity unavailable.');
      const profile = buildCampusProfileRecord({ tokenIdentifier: entryState.tokenIdentifier, verifiedEmail: entryState.verifiedEmail, input: { ...fields, homeUniversityId: entryState.classification.homeUniversityId, campusId: 'thu_town', affiliationType: entryState.classification.affiliationType ?? 'unknown' }, now: Date.now() });
      profile.portraitUrl = fields.portraitUrl;
      await onSave(profile);
    },
  };
  return onUseAnotherEmail
    ? <ClerkCharacterSetupForm {...formProps} onSignedOut={onUseAnotherEmail} />
    : <CharacterSetupForm {...formProps} />;
}

function EmailNotSupportedScreen({
  email,
  onBack,
  onUseAnotherEmail,
}: {
  email: string | null;
  onBack: () => void;
  onUseAnotherEmail?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <section className="mx-auto grid w-full max-w-4xl gap-3 border-[4px] border-[#24140d] bg-[#f8dfad]/95 p-2 shadow-[6px_6px_0_#5b3823] sm:border-[5px] sm:p-3 sm:shadow-[8px_8px_0_#5b3823]">
      <div className="border-[4px] border-[#24140d] bg-[#fff0bd] p-4">
        <h1 className="text-2xl font-black leading-tight sm:text-3xl">
          {t('entry.emailNotSupportedTitle')}
        </h1>
        <p className="mt-2 text-sm font-black leading-relaxed text-[#65412a]">
          {t('entry.emailNotSupportedBody')}
        </p>
        {email && <p className="mt-2 text-xs font-black text-[#65412a]">{email}</p>}
      </div>
      {email && <RegistrationEmailReport email={email} />}
      <div className="flex flex-wrap gap-2">
        {onUseAnotherEmail ? (
          <ClerkSignOutButton onSignedOut={onUseAnotherEmail} />
        ) : (
          <PixelButton onClick={onBack}>{t('entry.back')}</PixelButton>
        )}
      </div>
    </section>
  );
}

function ClerkSignOutButton({ onSignedOut }: { onSignedOut: () => void }) {
  const { t } = useTranslation();
  const { signOut } = useClerk();

  async function handleSignOut() {
    await signOutEntryAccount(onSignedOut, () => signOut());
  }

  return (
    <PixelButton type="button" tone="amber" onClick={() => void handleSignOut()}>
      {t('entry.useAnotherEmail')}
    </PixelButton>
  );
}

function CampusNotReadyScreen({
  comingSoon,
  campusRequested,
  campusRequesting,
  error,
  onRequestCampus,
  onUseAnotherEmail,
}: {
  comingSoon: boolean;
  campusRequested: boolean;
  campusRequesting: boolean;
  error: string;
  onRequestCampus: () => void;
  onUseAnotherEmail?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <section className="mx-auto grid w-full max-w-4xl gap-3 border-[4px] border-[#24140d] bg-[#f8dfad]/95 p-2 shadow-[6px_6px_0_#5b3823] sm:border-[5px] sm:p-3 sm:shadow-[8px_8px_0_#5b3823]">
      <div className="border-[4px] border-[#24140d] bg-[#fff0bd] p-4">
        <h1 className="text-2xl font-black leading-tight sm:text-3xl">
          {t(comingSoon ? 'campus.comingSoonTitle' : 'campus.notReadyTitle')}
        </h1>
        <p className="mt-2 text-sm font-black leading-relaxed text-[#65412a]">
          {t(comingSoon ? 'campus.comingSoonBody' : 'campus.notReadyBody')}
        </p>
      </div>
      <div className="grid gap-2">
        {!comingSoon && (
          <PixelButton
            tone="amber"
            onClick={onRequestCampus}
            disabled={campusRequested}
            loading={campusRequesting}
          >
            {campusRequesting
              ? t('entry.working')
              : campusRequested
                ? t('campus.campusRequested')
                : t('campus.requestCampus')}
          </PixelButton>
        )}
        {onUseAnotherEmail && <ClerkSignOutButton onSignedOut={onUseAnotherEmail} />}
      </div>
      {error && (
        <p
          className="border-[3px] border-[#24140d] bg-[#a34036] p-2 text-xs font-black text-white"
          role="alert"
        >
          {error}
        </p>
      )}
    </section>
  );
}

function BetaNotInvitedScreen({
  revoked,
  expired,
  onApply,
  onUseAnotherEmail,
}: {
  revoked: boolean;
  expired: boolean;
  onApply: () => void;
  onUseAnotherEmail?: () => void;
}) {
  const { t } = useTranslation();
  const titleKey = revoked
    ? 'entry.betaRevokedTitle'
    : expired
      ? 'entry.betaExpiredTitle'
      : 'entry.betaNotInvitedTitle';
  const bodyKey = revoked
    ? 'entry.betaRevokedBody'
    : expired
      ? 'entry.betaExpiredBody'
      : 'entry.betaNotInvitedBody';
  return (
    <section className="mx-auto grid w-full max-w-3xl gap-3 border-[4px] border-[#24140d] bg-[#f8dfad]/95 p-3 shadow-[6px_6px_0_#5b3823] sm:border-[5px] sm:p-4 sm:shadow-[8px_8px_0_#5b3823]">
      <div className="border-[4px] border-[#24140d] bg-[#fff0bd] p-4">
        <h1 className="text-2xl font-black leading-tight sm:text-3xl">{t(titleKey)}</h1>
        <p className="mt-2 text-sm font-black leading-relaxed text-[#65412a]">{t(bodyKey)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {!revoked && !expired ? (
          <PixelButton tone="green" onClick={onApply}>
            {t('entry.applyBeta')}
          </PixelButton>
        ) : null}
        {onUseAnotherEmail ? <ClerkSignOutButton onSignedOut={onUseAnotherEmail} /> : null}
      </div>
    </section>
  );
}

function EntryInput({
  label,
  labelAction,
  value,
  onChange,
  type = 'text',
  autoComplete,
  inputMode,
  readOnly = false,
  required = false,
  invalid = false,
  maxLength,
  description,
  descriptionId,
}: {
  label: string;
  labelAction?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  inputMode?: 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search';
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
  maxLength?: number;
  description?: string;
  descriptionId?: string;
}) {
  const inputId = useId();
  return (
    <div className="relative grid min-w-0 self-start gap-1 text-xs font-black">
      <div className="flex items-center gap-1.5">
        <label htmlFor={inputId}>{label}</label>
        {labelAction}
      </div>
      <input
        id={inputId}
        className={`min-w-0 border-4 border-[#24140d] bg-[#fff9dc] p-3 font-system text-sm font-bold text-[#24140d] outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a] sm:text-base ${readOnly ? 'opacity-75' : ''}`}
        type={type}
        value={value}
        autoComplete={autoComplete}
        inputMode={inputMode}
        readOnly={readOnly}
        required={required}
        maxLength={maxLength}
        aria-invalid={invalid || undefined}
        aria-describedby={description ? descriptionId : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {description && (
        <span
          id={descriptionId}
          className="text-right text-[11px] font-black tabular-nums text-[#65412a]"
        >
          {description}
        </span>
      )}
    </div>
  );
}

function PixelButton({
  children,
  tone = 'paper',
  type = 'button',
  disabled,
  loading = false,
  testId,
  ...buttonProps
}: {
  children: ReactNode;
  tone?: 'paper' | 'green' | 'blue' | 'amber';
  loading?: boolean;
  testId?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  const toneClass = {
    paper: 'bg-[#fff9dc] text-[#24140d]',
    green: 'bg-[#2f7d4f] text-white',
    blue: 'bg-[#2d6f91] text-white',
    amber: 'bg-[#dca82a] text-[#24140d]',
  }[tone];

  return (
    <button
      {...buttonProps}
      type={type}
      data-testid={testId}
      disabled={Boolean(disabled || loading)}
      aria-busy={loading || undefined}
      className={`inline-flex min-h-[44px] max-w-full items-center justify-center border-4 border-[#24140d] px-3 py-2 text-center text-[11px] font-black leading-tight shadow-[inset_3px_3px_0_rgba(255,255,255,.32),inset_-3px_-3px_0_rgba(36,20,13,.28)] outline-none transition-[filter,transform] focus-visible:ring-4 focus-visible:ring-[#fff0bd] focus-visible:ring-offset-2 focus-visible:ring-offset-[#24140d] active:translate-x-0.5 active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 sm:text-xs ${toneClass}`}
    >
      {children}
    </button>
  );
}
