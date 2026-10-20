import { BetaApplicationGroup } from './entry/BetaApplicationGroup';
import { useDockHeight } from './game-shell/useDockHeight';
import { useBoardContacts } from './game-shell/BoardContacts';
import { usePartnerAnalytics } from './game-shell/usePartnerAnalytics';

import { CharacterPortrait } from './game-shell/CharacterPortrait';
import { Stage } from '@pixi/react';
import { ConvexProvider, useConvex, useMutation, useQuery } from 'convex/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useElementSize } from 'usehooks-ts';
import { api } from '../../convex/_generated/api';
import type { CampusIdentityArgs } from '../../convex/campus/identity';
import type { BetaApplicationSubmission } from './entry/betaApplication';
import { BetaApplicationScreen, type GameEntryHandoff } from './entry/EntryFlow';
import {
  Badge,
  BrandMark,
  Icon,
  Modal,
  type ModalName,
  type IconName,
  PixelButton,
  type Tone,
} from './game-shell/shared';
import PixiGame from './PixiGame';
import { usePublicServerGameState, useVisitorServerGameState } from '../hooks/serverGame';
import { useHistoricalTime } from '../hooks/useHistoricalTime';
import { isSimulatedAuthEnabled } from '../simulatedAuth';
import { getPublicVisitorCatalog } from '../publicVisitor/catalog';
import type { CampusCatalogId, PublicCampusId, PublicVisitorCatalog } from '../publicVisitor/types';
import { useCampusAtmosphere } from './game-shell/useCampusAtmosphere';
import { getAtmosphereIcon, type AtmosphereMode } from './game-shell/atmosphere';
import { getCampusNightArtwork } from './game-shell/campusNightArtwork';
import { AtmosphereControls } from './game-shell/AtmosphereControls';
import { SponsorPanel } from './game-shell/SponsorPanel';
import { normalizeGameShellLanguage } from './game-shell/copy';
import { resolveSponsorBoardFeature } from './game-shell/sponsorBoard';
import { usePublicSponsorCampaigns } from './game-shell/useSponsorCampaigns';
import { useSponsorRotation } from './game-shell/useSponsorRotation';

type VisitorOverlay = 'gate' | 'application' | 'menu' | 'sponsors' | null;
type PublicPreviewPanel = 'contacts' | null;

export type VisitorWorldShellProps =
  | {
      mode: 'public';
      campusId: PublicCampusId;
      onRequestAuthentication: () => void;
      onExit: () => void;
    }
  | {
      mode: 'registered';
      entryHandoff: GameEntryHandoff;
      onSignOut?: () => Promise<void> | void;
      initialOverlay?: Extract<VisitorOverlay, 'application'> | null;
    };

export default function VisitorWorldShell(props: VisitorWorldShellProps) {
  const { t, i18n } = useTranslation();
  const convex = useConvex();
  const [mapRef, { width, height }] = useElementSize();
  const isPublic = props.mode === 'public';
  const entryHandoff = props.mode === 'registered' ? props.entryHandoff : null;
  const universityId = props.mode === 'public' ? props.campusId : props.entryHandoff.campusId;
  const catalog = useMemo(
    () => getPublicVisitorCatalog(universityId as CampusCatalogId),
    [universityId],
  );
  const [overlay, setOverlay] = useState<VisitorOverlay>(
    props.mode === 'registered' ? (props.initialOverlay ?? null) : null,
  );
  const [publicPanel, setPublicPanel] = useState<PublicPreviewPanel>(null);
  const [signingOut, setSigningOut] = useState(false);
  const atmosphere = useCampusAtmosphere(import.meta.env.VITE_TTOWN_MAP_ATMOSPHERE);
  const sponsorBoardEnabled = resolveSponsorBoardFeature(import.meta.env.VITE_TTOWN_SPONSOR_BOARD);
  const sponsorCampaignState = usePublicSponsorCampaigns(
    normalizeGameShellLanguage(i18n.resolvedLanguage),
    sponsorBoardEnabled,
  );
  const sponsorRotation = useSponsorRotation(
    sponsorCampaignState,
    sponsorBoardEnabled && resolveSponsorBoardFeature(import.meta.env.VITE_TTOWN_SPONSOR_ROTATION),
  );
  const [selectedSponsorId, setSelectedSponsorId] = useState<string>();
  const partnerAnalytics = usePartnerAnalytics(
    sponsorBoardEnabled,
    overlay === 'sponsors',
    normalizeGameShellLanguage(i18n.resolvedLanguage),
  );
  useEffect(() => {
    if (overlay !== 'sponsors') setSelectedSponsorId(undefined);
  }, [overlay]);
  const boardContact = useBoardContacts(
    normalizeGameShellLanguage(i18n.resolvedLanguage),
    sponsorBoardEnabled && overlay === 'sponsors',
  );
  const campusIdentityArgs = useMemo<CampusIdentityArgs>(() => {
    if (entryHandoff && isSimulatedAuthEnabled() && entryHandoff.verifiedEmail) {
      return {
        simulatedEmail: entryHandoff.verifiedEmail,
        tokenIdentifier: entryHandoff.tokenIdentifier,
      };
    }
    return {};
  }, [entryHandoff]);

  const campusTown = useQuery(
    api.campus.getUniversityTown,
    isPublic ? 'skip' : { universityId, ...campusIdentityArgs },
  );
  const registeredWorldStatus = useQuery(
    api.world.visitorWorldStatusForUniversity,
    isPublic ? 'skip' : { universityId, ...campusIdentityArgs },
  );
  const publicWorldStatus = useQuery(
    api.world.publicWorldStatusForUniversity,
    isPublic ? { campusId: universityId as PublicCampusId } : 'skip',
  );
  const applicationStatus = useQuery(
    api.campusBetaApplications.getMyApplicationStatus,
    isPublic ? 'skip' : campusIdentityArgs,
  );
  const admissionSettings = useQuery(api.campusBetaApplications.getRegistrationMode, {});
  const applicationRequired = admissionSettings?.applicationRequired ?? true;
  const submitAuthenticatedApplication = useMutation(
    api.campusBetaApplications.submitAuthenticatedApplication,
  );
  const worldStatus = isPublic ? publicWorldStatus : registeredWorldStatus;
  const worldId = worldStatus?.worldId;
  const engineId = worldStatus?.engineId;
  const registeredServerState = useVisitorServerGameState(
    isPublic ? undefined : worldId,
    campusIdentityArgs,
  );
  const publicServerState = usePublicServerGameState(
    isPublic ? (universityId as PublicCampusId) : undefined,
  );
  const { game, worldState } = isPublic ? publicServerState : registeredServerState;
  const nightArtworkUrl = atmosphere.enabled
    ? getCampusNightArtwork(universityId, game?.worldMap)
    : undefined;
  const { historicalTime } = useHistoricalTime(worldState?.engine);
  const townName = campusTown?.town?.shortName || catalog.shortName;
  const verifiedEmail = entryHandoff?.verifiedEmail ?? '';

  const openGate = useCallback(() => setOverlay('gate'), []);
  const openSponsorBoard = useCallback((campaignId?: string) => {
    setSelectedSponsorId(campaignId);
    setOverlay('sponsors');
  }, []);
  const setSponsorModal = useCallback((modal: ModalName) => {
    setOverlay(modal === 'sponsors' ? 'sponsors' : null);
  }, []);
  const submitApplication = useCallback(
    async (input: BetaApplicationSubmission) => {
      const { email: _verifiedEmail, ...application } = input;
      const result = await submitAuthenticatedApplication({
        ...application,
        ...campusIdentityArgs,
      });
      return { accepted: result.accepted, receiptId: result.receiptId };
    },
    [campusIdentityArgs, submitAuthenticatedApplication],
  );

  const handleSignOut = useCallback(async () => {
    if (signingOut || props.mode !== 'registered') return;
    setSigningOut(true);
    try {
      await props.onSignOut?.();
    } finally {
      setSigningOut(false);
    }
  }, [props, signingOut]);

  const handleDockAction = useCallback(
    (action: VisitorDockAction) => {
      if (!isPublic) {
        openGate();
        return;
      }
      if (action === 'socialSquare') {
        openGate();
        return;
      }
      setPublicPanel(action);
    },
    [isPublic, openGate],
  );

  return (
    <section
      className="webgame-shell webgame-shell-v11 webgame-viewport overflow-hidden bg-[#24140d] text-[#24140d]"
      style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }}
      data-testid="visitor-world-shell"
      data-access-mode={isPublic ? 'public' : 'registered'}
    >
      <div className="webgame-viewport-frame relative h-full overflow-hidden border-[6px] border-[#24140d] bg-[#ecd09b]">
        <header className="webgame-hud absolute left-0 right-0 top-0 z-30 border-b-[5px] border-[#24140d] bg-[#7c4728] text-white shadow-[0_6px_0_rgba(36,20,13,.22)]">
          <div className="webgame-hud-row grid h-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
            <div className="webgame-town-name flex min-w-0 items-center">
              <BrandMark townName={townName} />
            </div>
            <div className="webgame-hud-status flex min-w-0 items-center justify-center gap-2">
              {atmosphere.enabled && (
                <span
                  className="inline-flex items-center gap-1 text-xs tabular-nums"
                  data-atmosphere-icon={getAtmosphereIcon(atmosphere.phase)}
                >
                  <Icon name={getAtmosphereIcon(atmosphere.phase)} className="h-4 w-4" />
                  {atmosphere.clock.label}
                </span>
              )}
              {!isPublic ? (
                <button
                  type="button"
                  onClick={openGate}
                  className="inline-flex min-h-[44px] min-w-0 items-center gap-2 border-[4px] border-[#24140d] bg-[#fff9dc] px-3 py-2 text-xs font-black text-[#24140d] shadow-[inset_2px_2px_0_white,inset_-2px_-2px_0_#d7aa6c] outline-none focus-visible:ring-4 focus-visible:ring-[#fff0bd]"
                >
                  <span className="truncate">{t('gameShell.visitor.readOnlyBadge')}</span>
                </button>
              ) : null}
            </div>
            <button
              onClick={() => setOverlay('menu')}
              aria-label={t('gameShell.hud.openMenu')}
              type="button"
              data-testid="visitor-menu-button"
              className="grid min-h-[44px] min-w-[44px] place-items-center border-[4px] border-[#24140d] bg-[#fff9dc] text-[#24140d] shadow-[inset_2px_2px_0_white,inset_-2px_-2px_0_#d7aa6c] outline-none focus-visible:ring-4 focus-visible:ring-[#fff0bd]"
            >
              <Icon name="menu" className="h-5 w-5" />
            </button>
          </div>
        </header>

        <main
          ref={mapRef}
          className="absolute bottom-[var(--ttown-dock-height)] left-0 right-0 top-[var(--ttown-hud-height)] overflow-hidden bg-[#77aa55]"
          data-testid="visitor-map-slot"
          data-atmosphere-enabled={atmosphere.enabled ? 'true' : undefined}
          data-atmosphere-phase={atmosphere.enabled ? atmosphere.phase : undefined}
          data-streetlight-intensity={atmosphere.streetlightIntensity}
          data-night-artwork={nightArtworkUrl ? 'true' : undefined}
        >
          {worldId && engineId && game && width && height ? (
            <>
              <div
                className="webgame-map-canvas h-full w-full"
                style={
                  atmosphere.enabled && !nightArtworkUrl
                    ? {
                        filter: `brightness(${atmosphere.visual.brightness}) saturate(${atmosphere.visual.saturation}) contrast(${atmosphere.visual.contrast})`,
                      }
                    : undefined
                }
              >
                <Stage width={width} height={height} options={{ backgroundColor: 0x77aa55 }}>
                  <ConvexProvider client={convex}>
                    <PixiGame
                      game={game}
                      worldId={worldId}
                      engineId={engineId}
                      width={width}
                      height={height}
                      historicalTime={historicalTime}
                      worldRunning={worldState?.engine?.running === true}
                      setSelectedElement={openGate}
                      campusIdentityArgs={campusIdentityArgs}
                      universityId={universityId}
                      streetlightIntensity={atmosphere.streetlightIntensity}
                      nightArtworkUrl={nightArtworkUrl}
                      sponsorBoardEnabled={sponsorBoardEnabled}
                      sponsorRotation={sponsorRotation}
                      onOpenSponsorBoard={openSponsorBoard}
                      onSocialStationClick={openGate}
                      viewMode="visitor-overview"
                      onLockedInteraction={openGate}
                    />
                  </ConvexProvider>
                </Stage>
              </div>
              {atmosphere.enabled && !nightArtworkUrl && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{ backgroundColor: atmosphere.visual.overlay }}
                />
              )}
            </>
          ) : (
            <div className="grid h-full place-items-center bg-[#6fa45a] px-4 text-center">
              <div className="border-[5px] border-[#24140d] bg-[#fff9dc] p-4 text-sm font-black shadow-[6px_6px_0_rgba(36,20,13,.22)]">
                {worldStatus === null
                  ? t('gameShell.visitor.worldUnavailable')
                  : t('gameShell.map.loading')}
              </div>
            </div>
          )}
        </main>

        {!isPublic ? (
          <aside className="absolute left-1/2 top-[calc(var(--ttown-hud-height)+12px)] z-20 flex w-[min(92vw,620px)] -translate-x-1/2 items-center gap-3 border-[4px] border-[#24140d] bg-[#fff0bd]/95 p-2 text-xs font-black shadow-[5px_5px_0_rgba(36,20,13,.24)]">
            <span className="min-w-0 flex-1">
              {t(
                applicationRequired
                  ? 'gameShell.visitor.overviewNotice'
                  : 'entry.accessRestrictedBody',
              )}
            </span>
            <PixelButton tone="green" onClick={openGate}>
              {!applicationRequired
                ? t('entry.accessDetails')
                : applicationStatus
                  ? t('gameShell.visitor.viewApplication')
                  : t('entry.applyBeta')}
            </PixelButton>
          </aside>
        ) : null}

        <VisitorDock onAction={handleDockAction} />

        {overlay === 'sponsors' && sponsorBoardEnabled && (
          <SponsorPanel
            setModal={setSponsorModal}
            state={sponsorCampaignState}
            selectedCampaignId={selectedSponsorId}
            contact={boardContact}
            analytics={partnerAnalytics}
          />
        )}

        {(overlay === 'gate' || (!applicationRequired && overlay === 'application')) && (
          <VisitorGateDialog
            applicationStatus={applicationRequired ? applicationStatus : null}
            applicationRequired={applicationRequired}
            onApply={() => {
              if (props.mode === 'public') {
                props.onRequestAuthentication();
                return;
              }
              setOverlay('application');
            }}
            onClose={() => setOverlay(null)}
            publicAccess={isPublic}
          />
        )}
        {applicationRequired &&
          !isPublic &&
          overlay === 'application' &&
          applicationStatus === undefined && (
            <div
              className="absolute inset-0 z-50 grid place-items-center bg-[#24140d]/80 p-4"
              role="status"
              aria-live="polite"
            >
              <div className="border-[4px] border-[#24140d] bg-[#fff9dc] p-4 text-sm font-black shadow-[6px_6px_0_rgba(36,20,13,.24)]">
                {t('gameShell.map.loading')}
              </div>
            </div>
          )}
        {applicationRequired &&
          !isPublic &&
          overlay === 'application' &&
          applicationStatus === null && (
            <div className="absolute inset-0 z-50 overflow-y-auto bg-[#24140d]/80 p-3 pt-[calc(var(--ttown-safe-top)+12px)] sm:p-6">
              <BetaApplicationScreen
                onBack={() => setOverlay(null)}
                onSubmit={submitApplication}
                afterSubmit={<BetaApplicationGroup />}
                initialEmail={verifiedEmail}
                emailReadOnly
              />
            </div>
          )}
        {applicationRequired &&
          !isPublic &&
          overlay === 'application' &&
          applicationStatus !== undefined &&
          applicationStatus !== null && (
            <VisitorGateDialog
              applicationStatus={applicationStatus}
              onApply={() => undefined}
              onClose={() => setOverlay(null)}
            />
          )}
        {isPublic && publicPanel ? (
          <PublicPreviewPanelModal
            panel={publicPanel}
            catalog={catalog}
            onClose={() => setPublicPanel(null)}
            onParticipate={() => {
              setPublicPanel(null);
              openGate();
            }}
          />
        ) : null}
        {overlay === 'menu' && (
          <VisitorSystemMenu
            email={isPublic ? undefined : verifiedEmail}
            language={i18n.resolvedLanguage}
            onLanguage={(language) => void i18n.changeLanguage(language)}
            onClose={() => setOverlay(null)}
            onSignOut={isPublic ? undefined : () => void handleSignOut()}
            onExit={props.mode === 'public' ? props.onExit : undefined}
            signingOut={signingOut}
            atmosphereEnabled={atmosphere.enabled}
            atmosphereMode={atmosphere.mode}
            onAtmosphereMode={atmosphere.setMode}
          />
        )}
      </div>
    </section>
  );
}

type VisitorDockAction = 'contacts' | 'socialSquare';

function VisitorDock({ onAction }: { onAction: (action: VisitorDockAction) => void }) {
  const { t } = useTranslation();
  const dockRef = useDockHeight();
  const actions: Array<{
    id: VisitorDockAction;
    icon: IconName;
    tone: Tone;
    label: string;
    testId: string;
  }> = [
    {
      id: 'contacts',
      icon: 'chat',
      tone: 'blue',
      label: t('gameShell.dock.contacts'),
      testId: 'visitor-dock-contacts',
    },

    {
      id: 'socialSquare',
      icon: 'signal',
      tone: 'purple',
      label: t('gameShell.dock.socialSquare'),
      testId: 'visitor-dock-social-square',
    },
  ];
  return (
    <footer
      ref={dockRef}
      className="webgame-bottom-dock absolute bottom-0 left-0 right-0 z-30 border-t-[5px] border-[#24140d] bg-[#7c4728] shadow-[0_-6px_0_rgba(36,20,13,.22)]"
    >
      <div
        style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}
        className="webgame-dock-grid mx-auto grid h-full max-w-[960px] items-stretch gap-1"
      >
        {actions.map((action) => (
          <button
            key={action.testId}
            type="button"
            onClick={() => onAction(action.id)}
            data-testid={action.testId}
            className="webgame-dock-button relative grid min-h-[44px] min-w-0 place-items-center gap-1 border-[3px] border-[#24140d] bg-[#fff9dc] px-1 py-1 text-[10px] font-black leading-tight text-[#24140d] shadow-[inset_2px_2px_0_white,inset_-2px_-2px_0_#d7aa6c] outline-none focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-[#fff0bd]"
          >
            <Badge icon={action.icon} tone={action.tone} size="sm" />
            <span className="webgame-dock-label max-w-full">{action.label}</span>
          </button>
        ))}
      </div>
    </footer>
  );
}

function PublicPreviewPanelModal({
  panel,
  catalog,
  onClose,
  onParticipate,
}: {
  panel: Exclude<PublicPreviewPanel, null>;
  catalog: PublicVisitorCatalog;
  onClose: () => void;
  onParticipate: () => void;
}) {
  const { t } = useTranslation();
  const titles: Record<Exclude<PublicPreviewPanel, null>, string> = {
    contacts: t('gameShell.dock.contacts'),
  };

  return (
    <Modal title={titles[panel]} onClose={onClose} wide testId={`public-preview-${panel}`}>
      {panel === 'contacts' ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.npcs.map((npc) => (
            <article
              key={npc.id}
              className="grid grid-cols-[64px_1fr] gap-3 border-[3px] border-[#24140d] bg-[#fff9dc] p-3 text-xs font-black"
            >
              <CharacterPortrait
                characterKey={npc.characterKey}
                name={npc.name}
                size="lg"
                decorative
              />
              <div className="min-w-0">
                <h3 className="m-0 break-words text-base">{npc.name}</h3>
                <p className="m-0 mt-1 text-[#65412a]">{npc.role}</p>
                <p className="mb-0 mt-2 font-bold leading-relaxed text-[#65412a]">{npc.bio}</p>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      <div className="mt-4 flex justify-end">
        <PixelButton tone="green" onClick={onParticipate}>
          {t('entry.signInOrRegister')}
        </PixelButton>
      </div>
    </Modal>
  );
}

function VisitorGateDialog({
  applicationStatus,
  onApply,
  onClose,
  publicAccess = false,
  applicationRequired = true,
}: {
  applicationStatus:
    | {
        receiptId: string;
        status: 'submitted' | 'shortlisted' | 'approved' | 'not_selected' | 'withdrawn';
      }
    | null
    | undefined;
  onApply: () => void;
  onClose: () => void;
  publicAccess?: boolean;
  applicationRequired?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="absolute inset-0 z-50 flex flex-col items-center overflow-y-auto bg-[#24140d]/72 p-4"
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="visitor-gate-title"
        className="my-auto grid w-full max-w-lg shrink-0 gap-3 border-[5px] border-[#24140d] bg-[#fff9dc] p-5 text-center text-sm font-black shadow-[8px_8px_0_rgba(36,20,13,.35)]"
      >
        <h1 id="visitor-gate-title" className="m-0 text-2xl">
          {!applicationRequired && !publicAccess
            ? t('entry.accessRestrictedTitle')
            : applicationStatus
              ? t('gameShell.visitor.applicationSubmittedTitle')
              : t('gameShell.visitor.actionLockedTitle')}
        </h1>
        <p className="m-0 leading-relaxed text-[#65412a]">
          {!applicationRequired
            ? t(publicAccess ? 'entry.openRegistrationBody' : 'entry.accessRestrictedBody')
            : applicationStatus
              ? t('gameShell.visitor.applicationStatusBody', {
                  status: t(`gameShell.visitor.applicationStatus.${applicationStatus.status}`),
                })
              : t('gameShell.visitor.actionLockedBody')}
        </p>
        {applicationStatus ? (
          <p className="m-0 break-all border-[3px] border-[#24140d] bg-[#fff0bd] p-2 text-xs">
            {t('entry.betaApplicationReceipt', { receiptId: applicationStatus.receiptId })}
          </p>
        ) : null}
        {applicationStatus && ['submitted', 'shortlisted'].includes(applicationStatus.status) && (
          <BetaApplicationGroup />
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          {!applicationStatus && (applicationRequired || publicAccess) ? (
            <PixelButton tone="green" onClick={onApply}>
              {publicAccess ? t('entry.signInOrRegister') : t('entry.applyBeta')}
            </PixelButton>
          ) : null}
          <PixelButton tone="paper" onClick={onClose}>
            {t('entry.back')}
          </PixelButton>
        </div>
      </section>
    </div>
  );
}

function VisitorSystemMenu({
  email,
  language,
  onLanguage,
  onClose,
  onSignOut,
  onExit,
  signingOut,
  atmosphereEnabled,
  atmosphereMode,
  onAtmosphereMode,
}: {
  email?: string;
  language?: string;
  onLanguage: (language: 'en' | 'zh') => void;
  onClose: () => void;
  onSignOut?: () => void;
  onExit?: () => void;
  signingOut: boolean;
  atmosphereEnabled: boolean;
  atmosphereMode: AtmosphereMode;
  onAtmosphereMode: (mode: AtmosphereMode) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="absolute inset-0 z-50 grid place-items-center bg-[#24140d]/72 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="visitor-menu-title"
        className="grid w-full max-w-md gap-3 border-[5px] border-[#24140d] bg-[#fff9dc] p-5 text-sm font-black shadow-[8px_8px_0_rgba(36,20,13,.35)]"
      >
        <h1 id="visitor-menu-title" className="m-0 text-2xl">
          {t('gameShell.visitor.systemMenuTitle')}
        </h1>
        {email ? <p className="m-0 break-all text-xs text-[#65412a]">{email}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          {(['zh', 'en'] as const).map((candidate) => (
            <PixelButton
              key={candidate}
              tone={language?.startsWith(candidate) ? 'amber' : 'paper'}
              onClick={() => onLanguage(candidate)}
            >
              {candidate.toUpperCase()}
            </PixelButton>
          ))}
        </div>
        {atmosphereEnabled && (
          <AtmosphereControls mode={atmosphereMode} onChange={onAtmosphereMode} />
        )}
        <a
          className="min-h-[44px] border-[3px] border-[#24140d] bg-[#fff0bd] p-3 text-center underline"
          href={`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}beta-privacy.html`}
          target="_blank"
          rel="noreferrer"
        >
          {t('profile.betaPrivacyLink')}
        </a>
        <div className="grid gap-2 sm:grid-cols-2">
          {onSignOut ? (
            <PixelButton tone="red" onClick={onSignOut} disabled={signingOut} loading={signingOut}>
              {t('gameShell.menu.signOut')}
            </PixelButton>
          ) : null}
          {onExit ? (
            <PixelButton tone="paper" onClick={onExit}>
              {t('gameShell.visitor.backHome')}
            </PixelButton>
          ) : null}
          <PixelButton tone="paper" onClick={onClose}>
            {t('gameShell.visitor.continueViewing')}
          </PixelButton>
        </div>
      </section>
    </div>
  );
}
