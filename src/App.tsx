import { SchoolRegistryProvider } from './components/entry/SchoolRegistryContext';
import { EntryLoadingScreen } from './components/entry/EntryLoadingScreen';
import { deleteEntryAccount, shouldResumeAccountSetup } from './components/entry/accountEntryFlow';
import { clearPetSession } from './components/pet-adventure/requestLedger';
import { clearIntroProgress } from './components/entry/intro/progress';
import {
  EntryFlow,
  type EntryCampusProfileMutationInput,
  type EntryCampusRequestInput,
  type EntryStateResolverInput,
  type EntryStateStatus,
  type GameEntryHandoff,
} from './components/entry/EntryFlow.tsx';

import { BetaApplicationGroup } from './components/entry/BetaApplicationGroup';

import { ToastContainer } from 'react-toastify';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useConvex, useConvexAuth, useMutation, useQuery } from 'convex/react';
import { useClerk, useUser } from '@clerk/clerk-react';
import { useTranslation } from 'react-i18next';
import { api } from '../convex/_generated/api';
import { resolveTtownUiV2 } from './uiPolish';
import { ttownPortraitsV1Enabled } from './portraitFeature';
import {
  clearLocalCampusHandoffState,
  clearPublicVisitorCampusId,
  clearPublicVisitorHandoffState,
  readPublicVisitorCampusId,
  readPublicVisitorIntent,
  savePublicVisitorBetaApplicationIntent,
  savePublicVisitorCampusId,
  type PublicVisitorCampusId,
} from './localCampusState';
import { isSimulatedAuthEnabled } from './simulatedAuth';
import StarterResidentSwitcher, { useStarterSession } from './dev/StarterResidentSwitcher';
import { ErrorBoundary, getErrorBoundaryCopy } from './components/ErrorBoundary';
import { logDevelopmentError } from './userFacingErrors';
import {
  BetaApplicationSubmissionError,
  type BetaApplicationSubmission,
} from './components/entry/betaApplication';

const GameShell = lazy(() => import('./components/GameShell.tsx'));
const VisitorWorldShell = lazy(() => import('./components/VisitorWorldShell.tsx'));
const publicVisitorEnabled = import.meta.env.VITE_TTOWN_PUBLIC_VISITOR === 'true';

export default function Home() {
  return (
    <ErrorBoundary
      onError={(error) => logDevelopmentError('application-boundary', error)}
      fallback={() => <ApplicationErrorScreen />}
    >
      <HomeRouter />
    </ErrorBoundary>
  );
}

function HomeRouter() {
  const hasConvexUrl = Boolean(import.meta.env.VITE_CONVEX_URL);
  const clerkConfigured = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
  const simulatedAuthEnabled = isSimulatedAuthEnabled();

  if (!hasConvexUrl) {
    return (
      <ConfigurationError message="T-Town is missing its Convex connection. Configure VITE_CONVEX_URL before continuing." />
    );
  }
  if (clerkConfigured) {
    return <ClerkConvexHome />;
  }
  if (simulatedAuthEnabled) {
    return <><StarterResidentSwitcher /><HomeExperience sessionStatus="authenticated" /></>;
  }
  return (
    <ConfigurationError message="T-Town is missing Clerk authentication. Local simulation must be enabled explicitly." />
  );
}

function ClerkConvexHome() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  return (
    <ClerkHome
      convexSessionStatus={
        isLoading ? 'loading' : isAuthenticated ? 'authenticated' : 'unauthenticated'
      }
    />
  );
}

function ClerkHome({
  convexSessionStatus,
}: {
  convexSessionStatus: 'loading' | 'authenticated' | 'unauthenticated';
}) {
  const { user, isLoaded, isSignedIn } = useUser();
  const clerk = useClerk();
  const signOut = useCallback(() => clerk.signOut(), [clerk]);
  const deleteAccount = useCallback(async () => {
    if (!user) throw new Error('Clerk user is unavailable.');
    await user.delete();
  }, [user]);
  const sessionStatus =
    !isLoaded || convexSessionStatus === 'loading'
      ? 'loading'
      : isSignedIn && convexSessionStatus === 'authenticated'
        ? 'authenticated'
        : 'unauthenticated';

  return (
    <HomeExperience
      sessionStatus={sessionStatus}
      accountId={user?.id ?? null}
      onClerkSignOut={signOut}
      onClerkDeleteAccount={deleteAccount}
    />
  );
}

function HomeExperience({
  sessionStatus,
  accountId = null,
  onClerkSignOut,
  onClerkDeleteAccount,
}: {
  sessionStatus: 'loading' | 'authenticated' | 'unauthenticated';
  accountId?: string | null;
  onClerkSignOut?: () => Promise<void>;
  onClerkDeleteAccount?: () => Promise<void>;
}) {
  const { i18n } = useTranslation();
  const [entryHandoff, setEntryHandoff] = useState<GameEntryHandoff | null>(null);
  const [profileEditRequested, setProfileEditRequested] = useState(false);
  const [publicVisitorEntry, setPublicVisitorEntry] = useState<{
    campusId: PublicVisitorCampusId | null;
    registrationRequested: boolean;
  }>(() => ({
    campusId: publicVisitorEnabled ? readPublicVisitorCampusId() : null,
    registrationRequested: publicVisitorEnabled ? Boolean(readPublicVisitorIntent()) : false,
  }));
  const previousAccountId = useRef<string | null>(accountId);
  const uiV2Enabled = resolveTtownUiV2(import.meta.env.VITE_TTOWN_UI_V2);
  const documentLanguage = i18n.resolvedLanguage?.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
  const handoffEntryArgs = useMemo(() => {
    if (!entryHandoff || sessionStatus !== 'authenticated') return null;
    if (isSimulatedAuthEnabled()) {
      return {
        tokenIdentifier: entryHandoff.tokenIdentifier ?? entryHandoff.profile?.tokenIdentifier,
        verifiedEmail: entryHandoff.verifiedEmail ?? entryHandoff.profile?.verifiedEmail,
      };
    }
    return {};
  }, [entryHandoff, sessionStatus]);
  const liveEntryState = useQuery(api.campusEntry.getEntryState, handoffEntryArgs ?? 'skip');
  const resumeAccountSetup = shouldResumeAccountSetup(liveEntryState);

  useLayoutEffect(() => {
    const previousLanguage = document.documentElement.lang;
    document.documentElement.lang = documentLanguage;
    return () => {
      document.documentElement.lang = previousLanguage;
    };
  }, [documentLanguage]);

  useLayoutEffect(() => {
    document.documentElement.dataset.ttownUiV2 = uiV2Enabled ? 'true' : 'false';
    return () => {
      delete document.documentElement.dataset.ttownUiV2;
    };
  }, [uiV2Enabled]);

  useLayoutEffect(() => {
    document.documentElement.dataset.ttownPortraitsV1 = ttownPortraitsV1Enabled ? 'true' : 'false';
    return () => {
      delete document.documentElement.dataset.ttownPortraitsV1;
    };
  }, []);

  useLayoutEffect(() => {
    if (sessionStatus === 'loading') return;
    const accountChanged =
      previousAccountId.current !== null &&
      accountId !== null &&
      previousAccountId.current !== accountId;
    if (sessionStatus === 'unauthenticated' || accountChanged) {
      setEntryHandoff(null);
      setProfileEditRequested(false);
      clearLocalCampusHandoffState();
    }
    if (accountChanged) {
      clearPublicVisitorHandoffState();
      setPublicVisitorEntry({ campusId: null, registrationRequested: false });
    }
    previousAccountId.current = accountId;
  }, [accountId, sessionStatus]);

  useEffect(() => {
    if (!entryHandoff || !liveEntryState) return;
    if (shouldResumeAccountSetup(liveEntryState)) {
      setEntryHandoff(null);
      setProfileEditRequested(false);
      clearLocalCampusHandoffState();
      return;
    }
    if (entryHandoff.accessMode === 'visitor' && liveEntryState.accessMode === 'full') {
      setProfileEditRequested(false);
      setEntryHandoff(null);
      return;
    }
    if (
      entryHandoff.accessMode !== 'visitor' &&
      liveEntryState.accessMode === 'visitor' &&
      liveEntryState.campusId &&
      liveEntryState.verifiedEmail &&
      liveEntryState.tokenIdentifier
    ) {
      setProfileEditRequested(false);
      setEntryHandoff({
        campusId: liveEntryState.campusId,
        accessMode: 'visitor',
        profile: null,
        verifiedEmail: liveEntryState.verifiedEmail,
        tokenIdentifier: liveEntryState.tokenIdentifier,
      });
    }
  }, [entryHandoff, liveEntryState]);

  const enterGame = useCallback((handoff: GameEntryHandoff) => {
    setProfileEditRequested(false);
    setEntryHandoff(handoff);
    clearPublicVisitorHandoffState();
    setPublicVisitorEntry({ campusId: null, registrationRequested: false });
  }, []);

  const enterPublicVisitor = useCallback((campusId: PublicVisitorCampusId) => {
    savePublicVisitorCampusId(campusId);
    setPublicVisitorEntry({ campusId, registrationRequested: false });
  }, []);

  const exitPublicVisitor = useCallback(() => {
    clearPublicVisitorCampusId();
    setPublicVisitorEntry({ campusId: null, registrationRequested: false });
  }, []);

  const startPublicVisitorApplication = useCallback((campusId: PublicVisitorCampusId) => {
    savePublicVisitorBetaApplicationIntent(campusId);
    clearPublicVisitorCampusId();
    setPublicVisitorEntry({ campusId: null, registrationRequested: true });
  }, []);

  const cancelPublicVisitorApplication = useCallback(() => {
    clearPublicVisitorHandoffState();
    setPublicVisitorEntry({ campusId: null, registrationRequested: false });
  }, []);

  const editProfile = useCallback(() => {
    setProfileEditRequested(true);
  }, []);

  const signOut = useCallback(async () => {
    clearIntroProgress();
    localStorage.removeItem('ttown-beta-session-v1');
    clearPetSession();
    setEntryHandoff(null);
    setProfileEditRequested(false);
    clearLocalCampusHandoffState();
    clearPublicVisitorHandoffState();
    setPublicVisitorEntry({ campusId: null, registrationRequested: false });
    await onClerkSignOut?.();
  }, [onClerkSignOut]);

  const activePublicVisitorCampusId = publicVisitorEntry.campusId;
  const mayRenderPublicVisitor = !entryHandoff;
  if (publicVisitorEnabled && mayRenderPublicVisitor && activePublicVisitorCampusId) {
    return (
      <main className="webgame-app relative font-body">
        <ErrorBoundary
          resetKey={`public-visitor:${activePublicVisitorCampusId}`}
          onError={(error) => logDevelopmentError('public-visitor-boundary', error)}
          fallback={() => (
            <GameRuntimeErrorScreen language={documentLanguage} onSignOut={exitPublicVisitor} />
          )}
        >
          <Suspense
            fallback={
              <div
                className="webgame-viewport grid place-items-center bg-[#6fa7d8] font-black text-[#24140d]"
                role="status"
                aria-live="polite"
              >
                Loading T-Town...
              </div>
            }
          >
            <VisitorWorldShell
              mode="public"
              campusId={activePublicVisitorCampusId}
              onRequestAuthentication={() =>
                startPublicVisitorApplication(activePublicVisitorCampusId)
              }
              onExit={exitPublicVisitor}
            />
          </Suspense>
        </ErrorBoundary>
      </main>
    );
  }

  if (profileEditRequested || !entryHandoff || sessionStatus === 'unauthenticated' || resumeAccountSetup) {
    return (
      <ErrorBoundary
        fallback={({ reset }) => (
          <main className="entry-shell grid place-content-center gap-4 p-6" role="alert">
            <p>
              {documentLanguage === 'zh-CN'
                ? '学校邮箱信息暂时无法加载，请重试。'
                : 'School email information could not be loaded. Please retry.'}
            </p>
            <button type="button" onClick={reset}>
              {documentLanguage === 'zh-CN' ? '重试' : 'Retry'}
            </button>
          </main>
        )}
      >
        <ConvexEntryGate
          onSignOut={signOut}
          onDeleteAccount={onClerkDeleteAccount}
          onEnterGame={enterGame}
          onEnterPublicVisitor={publicVisitorEnabled ? enterPublicVisitor : undefined}
          startAuthenticationFromPublicVisitor={
            publicVisitorEnabled && publicVisitorEntry.registrationRequested
          }
          onCancelPublicVisitorIntent={cancelPublicVisitorApplication}
          profileEditRequested={profileEditRequested}
          profileToEdit={profileEditRequested ? entryHandoff?.profile : undefined}
        />
      </ErrorBoundary>
    );
  }

  if (sessionStatus === 'loading' || liveEntryState === undefined) {
    return (
      <main className="entry-shell grid place-content-center p-6 font-black" role="status" aria-live="polite">
        {i18n.t('entry.sessionStarting')}
      </main>
    );
  }

  return (
    <main className="webgame-app relative font-body">
      <ErrorBoundary
        resetKey={`${entryHandoff.campusId}:${entryHandoff.accessMode}:${accountId ?? 'local'}`}
        onError={(error) => logDevelopmentError('game-runtime-boundary', error)}
        fallback={() => (
          <GameRuntimeErrorScreen
            language={documentLanguage}
            onSignOut={() => {
              void signOut();
            }}
          />
        )}
      >
        <Suspense
          fallback={
            <div
              className="webgame-viewport grid place-items-center bg-[#6fa7d8] font-black text-[#24140d]"
              role="status"
              aria-live="polite"
            >
              Loading T-Town...
            </div>
          }
        >
          {entryHandoff.accessMode === 'visitor' ? (
            <VisitorWorldShell
              mode="registered"
              entryHandoff={entryHandoff}
              onSignOut={signOut}
              initialOverlay={entryHandoff.openBetaApplication ? 'application' : null}
            />
          ) : (
            <GameShell
              entryHandoff={entryHandoff}
              onEditProfile={editProfile}
              onSignOut={signOut}
              onDeleteAccount={onClerkDeleteAccount}
            />
          )}
        </Suspense>
      </ErrorBoundary>

      <ToastContainer
        className="webgame-global-toasts"
        position="top-right"
        autoClose={2000}
        closeOnClick
        theme="dark"
      />
    </main>
  );
}

function ApplicationErrorScreen() {
  const copy = getErrorBoundaryCopy(document.documentElement.lang);
  return (
    <main className="webgame-viewport grid place-items-center bg-[#253645] p-6 text-[#24140d]">
      <section
        className="max-w-xl border-4 border-[#24140d] bg-[#fff9dc] p-5 shadow-[8px_8px_0_#5b3823]"
        role="alert"
      >
        <h1 className="m-0 text-2xl font-black">{copy.appTitle}</h1>
        <p className="mb-0 mt-3 font-bold leading-relaxed">{copy.appBody}</p>
        <button
          type="button"
          className="mt-4 min-h-[44px] border-4 border-[#24140d] bg-[#2f7d4f] px-4 py-2 font-black text-white outline-none focus-visible:ring-4 focus-visible:ring-[#fff0bd]"
          onClick={() => window.location.reload()}
        >
          {copy.reload}
        </button>
      </section>
    </main>
  );
}

function GameRuntimeErrorScreen({
  language,
  onSignOut,
}: {
  language: string;
  onSignOut: () => void;
}) {
  const copy = getErrorBoundaryCopy(language);
  return (
    <section className="webgame-viewport grid place-items-center overflow-hidden bg-[#6fa45a] p-4 text-[#24140d]">
      <div
        className="grid w-full max-w-lg gap-3 border-[5px] border-[#24140d] bg-[#fff9dc] p-5 text-center text-sm font-black shadow-[8px_8px_0_rgba(36,20,13,.28)]"
        role="alert"
      >
        <h1 className="m-0 text-2xl">{copy.gameTitle}</h1>
        <p className="m-0 leading-relaxed text-[#65412a]">{copy.gameBody}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            className="min-h-[44px] border-4 border-[#24140d] bg-[#2f7d4f] px-4 py-2 text-white outline-none focus-visible:ring-4 focus-visible:ring-[#fff0bd]"
            onClick={() => window.location.reload()}
          >
            {copy.reload}
          </button>
          <button
            type="button"
            className="min-h-[44px] border-4 border-[#24140d] bg-[#fff9dc] px-4 py-2 text-[#24140d] outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a]"
            onClick={onSignOut}
          >
            {copy.signOut}
          </button>
        </div>
      </div>
    </section>
  );
}

function ConfigurationError({ message }: { message: string }) {
  return (
    <main className="webgame-viewport grid place-items-center bg-[#253645] p-6 text-[#24140d]">
      <section
        className="max-w-xl border-4 border-[#24140d] bg-[#fff9dc] p-5 shadow-[8px_8px_0_#5b3823]"
        role="alert"
      >
        <h1 className="text-2xl font-black">T-Town configuration error</h1>
        <p className="mt-3 font-bold leading-relaxed">{message}</p>
      </section>
    </main>
  );
}

function ConvexEntryGate({
  onSignOut,
  onDeleteAccount,
  onEnterGame,
  onEnterPublicVisitor,
  startAuthenticationFromPublicVisitor,
  onCancelPublicVisitorIntent,
  profileEditRequested,
  profileToEdit,
}: {
  onSignOut?: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
  onEnterGame: (handoff: GameEntryHandoff) => void;
  onEnterPublicVisitor?: (campusId: PublicVisitorCampusId) => void;
  startAuthenticationFromPublicVisitor: boolean;
  onCancelPublicVisitorIntent: () => void;
  profileEditRequested: boolean;
  profileToEdit?: GameEntryHandoff['profile'];
}) {
  const clerkConfigured = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);

  return clerkConfigured ? (
    <ClerkConvexEntryGate
      onSignOut={onSignOut}
      onDeleteAccount={onDeleteAccount}
      onEnterGame={onEnterGame}
      onEnterPublicVisitor={onEnterPublicVisitor}
      startAuthenticationFromPublicVisitor={startAuthenticationFromPublicVisitor}
      onCancelPublicVisitorIntent={onCancelPublicVisitorIntent}
      profileEditRequested={profileEditRequested}
    />
  ) : (
    <PersistedConvexEntryGate
      onSignOut={onSignOut}
      onDeleteAccount={onDeleteAccount}
      onEnterGame={onEnterGame}
      onEnterPublicVisitor={onEnterPublicVisitor}
      startAuthenticationFromPublicVisitor={startAuthenticationFromPublicVisitor}
      onCancelPublicVisitorIntent={onCancelPublicVisitorIntent}
      entryStateStatus="ready"
      profileEditRequested={profileEditRequested}
      profileToEdit={profileToEdit}
    />
  );
}

function ClerkConvexEntryGate({
  onSignOut,
  onDeleteAccount,
  onEnterGame,
  onEnterPublicVisitor,
  startAuthenticationFromPublicVisitor,
  onCancelPublicVisitorIntent,
  profileEditRequested,
}: {
  onSignOut?: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
  onEnterGame: (handoff: GameEntryHandoff) => void;
  onEnterPublicVisitor?: (campusId: PublicVisitorCampusId) => void;
  startAuthenticationFromPublicVisitor: boolean;
  onCancelPublicVisitorIntent: () => void;
  profileEditRequested: boolean;
}) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const entryStateStatus: EntryStateStatus = isLoading
    ? 'loading'
    : isAuthenticated
      ? 'ready'
      : 'unavailable';

  return (
    <PersistedConvexEntryGate
      onSignOut={onSignOut}
      onDeleteAccount={onDeleteAccount}
      onEnterGame={onEnterGame}
      onEnterPublicVisitor={onEnterPublicVisitor}
      startAuthenticationFromPublicVisitor={startAuthenticationFromPublicVisitor}
      onCancelPublicVisitorIntent={onCancelPublicVisitorIntent}
      entryStateStatus={entryStateStatus}
      profileEditRequested={profileEditRequested}
    />
  );
}

function PersistedConvexEntryGate({
  onSignOut,
  onDeleteAccount,
  onEnterGame,
  onEnterPublicVisitor,
  startAuthenticationFromPublicVisitor,
  onCancelPublicVisitorIntent,
  entryStateStatus,
  profileEditRequested,
  profileToEdit,
}: {
  onSignOut?: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
  onEnterGame: (handoff: GameEntryHandoff) => void;
  onEnterPublicVisitor?: (campusId: PublicVisitorCampusId) => void;
  startAuthenticationFromPublicVisitor: boolean;
  onCancelPublicVisitorIntent: () => void;
  entryStateStatus: EntryStateStatus;
  profileEditRequested: boolean;
  profileToEdit?: GameEntryHandoff['profile'];
}) {
  const convex = useConvex();
  const developmentSession = useStarterSession();
  const registry = useQuery(api.schoolRegistry.publicSnapshot, {});
  const saveCampusProfile = useMutation(api.campusEntry.saveCampusProfile);
  const registerVerified = useMutation(api.betaAccess.registerVerifiedAccount);
  const redeemBetaCode = useMutation(api.betaAccess.redeemBetaCode);
  const prepareDeletion = useMutation(api.campusAccountDeletion.prepareAccountDeletion);
  const cancelDeletion = useMutation(api.campusAccountDeletion.cancelPreparedAccountDeletion);
  const deleteWaitingAccount = onDeleteAccount ? () => deleteEntryAccount({
    prepare: () => prepareDeletion({}),
    cancel: (jobId) => cancelDeletion({ jobId }),
    deleteAccount: onDeleteAccount,
    signOut: onSignOut,
  }) : undefined;
  const previewGeneration = useQuery(api.betaAccess.previewGeneration, {});
  const [generationReady,setGenerationReady]=useState(false);
  useEffect(()=>{
    if(previewGeneration===undefined)return;
    if(isSimulatedAuthEnabled() && previewGeneration){
      const previous=localStorage.getItem('ttown-beta-preview-generation');
      if(previous!==previewGeneration){
        for(const storage of [localStorage,sessionStorage]){
          for(const key of Object.keys(storage))if(/^(ttown|t-town|campus|pet)/i.test(key))storage.removeItem(key);
        }
        clearIntroProgress();clearLocalCampusHandoffState();
        localStorage.setItem('ttown-beta-preview-generation',previewGeneration);
      }
    }
    setGenerationReady(true);
  },[previewGeneration]);
  const uploadPortrait = useCallback((input: EntryStateResolverInput & {bytes:ArrayBuffer;crop:{x:number;y:number;size:number}}) => convex.action(api.profilePortraits.upload,input),[convex]);
  const requestCampus = useMutation(api.campusEntry.requestCampus);
  const submitAuthenticatedApplication = useMutation(
    api.campusBetaApplications.submitAuthenticatedApplication,
  );
  const resolveEntryState = useCallback(
    (input: EntryStateResolverInput) => convex.query(api.campusEntry.getEntryState, input),
    [convex],
  );
  const saveProfile = useCallback(
    (input: EntryCampusProfileMutationInput) => saveCampusProfile(input),
    [saveCampusProfile],
  );
  const requestNewCampus = useCallback(
    (input: EntryCampusRequestInput) => requestCampus(input),
    [requestCampus],
  );
  const checkRegistrationEligibility = useCallback(
    async (email: string) => {
      const result = await convex.query(api.schoolRegistry.checkEmail, { email });
      return { eligible: result.eligible, homeUniversityId: result.classification.homeUniversityId };
    },
    [convex],
  );
  const submitApplication = useCallback(
    async (input: BetaApplicationSubmission) => {
      const { email: _verifiedEmail, ...application } = input;
      try {
        const result = await submitAuthenticatedApplication({
          departmentStage: application.departmentStage,
          wechatId: application.wechatId?.trim() || undefined,
          motivation: application.motivation,
          featureInterests: application.featureInterests,
          featureInterestOther: application.featureInterestOther,
          discoverySource: application.discoverySource,
          discoverySourceOther: application.discoverySourceOther,
          participationIntent: application.participationIntent,
          privacyConsentVersion: application.privacyConsentVersion,
          website: application.website,
        });
        return { accepted: true as const, receiptId: result.receiptId };
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        throw new BetaApplicationSubmissionError(
          message.includes('Closed-beta applications are not open yet.') ? 'closed' : 'failed',
        );
      }
    },
    [submitAuthenticatedApplication],
  );

  if (!registry || !generationReady)
    return <EntryLoadingScreen />;
  return (
    <SchoolRegistryProvider registry={registry}>
      <EntryFlow
        onDeleteAccount={deleteWaitingAccount}
        onEnterGame={onEnterGame}
        onEnterPublicVisitor={onEnterPublicVisitor}
        startAuthenticationFromPublicVisitor={startAuthenticationFromPublicVisitor}
        onCancelPublicVisitorIntent={onCancelPublicVisitorIntent}
        onResolveEntryState={resolveEntryState}
        entryStateStatus={entryStateStatus}
        profileEditRequested={profileEditRequested}
        profileToEdit={profileToEdit}
        onRegisterVerified={registerVerified}
        onRedeemBetaCode={redeemBetaCode}
        onUploadPortrait={uploadPortrait}
        previewGeneration={previewGeneration}
        developmentSession={developmentSession}
        onSaveCampusProfile={saveProfile}
        onRequestCampus={requestNewCampus}
        onCheckRegistrationEligibility={checkRegistrationEligibility}
        onSubmitBetaApplication={submitApplication}
        betaApplicationAfterSubmit={<BetaApplicationGroup />}
        applicationRequired={false}
      />
    </SchoolRegistryProvider>
  );
}
