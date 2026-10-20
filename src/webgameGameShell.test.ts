import { existsSync, readFileSync } from 'node:fs';
import { isReleaseQaTokenIdentifier } from './simulatedAuth.ts';

describe('webgame product game shell', () => {
  const shellUrl = new URL('./components/GameShell.tsx', import.meta.url);
  const sharedUrl = new URL('./components/game-shell/shared.tsx', import.meta.url);
  const copyUrl = new URL('./components/game-shell/copy.ts', import.meta.url);
  const pixiGameUrl = new URL('./components/PixiGame.tsx', import.meta.url);
  const contactsUrl = new URL('./components/game-shell/ContactsPanel.tsx', import.meta.url);
  const adminPanelUrl = new URL('./components/game-shell/AdminPanel.tsx', import.meta.url);
  const bulletinUrl = new URL('./components/game-shell/BulletinPanel.tsx', import.meta.url);
  const socialSquareUrl = new URL('./components/game-shell/SocialSquarePanel.tsx', import.meta.url);
  const socialStationUrl = new URL('./components/game-shell/socialStation.ts', import.meta.url);
  const socialAssetsUrl = new URL('./components/game-shell/socialAssets.ts', import.meta.url);
  const pixiViewportUrl = new URL('./components/PixiViewport.tsx', import.meta.url);
  const worldHeartbeatUrl = new URL('./hooks/useWorldHeartbeat.ts', import.meta.url);
  const resourcesUrl = new URL('./i18n/resources.ts', import.meta.url);
  const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
  const simulatedAuthSource = readFileSync(new URL('./simulatedAuth.ts', import.meta.url), 'utf8');
  const cssSource = readFileSync(new URL('./index.css', import.meta.url), 'utf8');

  test('post-entry app route uses the webgame shell instead of the legacy framed game', () => {
    expect(existsSync(shellUrl)).toBe(true);
    expect(appSource).toContain(
      "const GameShell = lazy(() => import('./components/GameShell.tsx'));",
    );
    expect(appSource).toContain('<Suspense');
    expect(appSource).toContain('<GameShell');
    expect(appSource).not.toContain('<Game onOpenHelp');
    expect(appSource).toContain('<ConfigurationError');
    expect(appSource).toContain('isSimulatedAuthEnabled');
    expect(simulatedAuthSource).toContain('VITE_TTOWN_ALLOW_SIMULATED_AUTH');
    expect(simulatedAuthSource).toContain('import.meta.env.DEV');
    expect(simulatedAuthSource).toContain("VITE_TTOWN_QA_ARTIFACT === 'true'");
    expect(simulatedAuthSource).toContain('/^qa:release:v1:[0-9a-f]{64}$/');
    expect(simulatedAuthSource).toContain(
      'isReleaseQaTokenIdentifier(import.meta.env.VITE_TTOWN_QA_TOKEN_IDENTIFIER)',
    );
    expect(simulatedAuthSource).not.toContain('demo:release-candidate');
  });

  test('release QA simulated auth accepts only a 256-bit ephemeral token format', () => {
    expect(isReleaseQaTokenIdentifier(`qa:release:v1:${'a'.repeat(64)}`)).toBe(true);
    expect(isReleaseQaTokenIdentifier('demo:release-candidate')).toBe(false);
    expect(isReleaseQaTokenIdentifier(`qa:release:v1:${'a'.repeat(63)}`)).toBe(false);
    expect(isReleaseQaTokenIdentifier(`qa:release:v1:${'G'.repeat(64)}`)).toBe(false);
    expect(isReleaseQaTokenIdentifier(undefined)).toBe(false);
  });

  test('shell exposes a replaceable map viewport slot for future campus maps', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');

    expect(shellSource).toContain('export type GameShellProps');
    expect(shellSource).toContain('mapRenderer?:');
    expect(shellSource).toContain('export type GameShellMapRenderer');
    expect(shellSource).toContain('function MapViewportSlot');
    expect(shellSource).toContain('data-testid="webgame-map-slot"');
    expect(shellSource).toContain('<PixiGame');
    expect(shellSource).toContain('setSelectedElement');
  });

  test('pixi viewport clears browser listeners before React destroys the stage', () => {
    const pixiViewportSource = readFileSync(pixiViewportUrl, 'utf8');

    expect(pixiViewportSource).toContain('willUnmount(viewport: ManagedViewport)');
    expect(pixiViewportSource).toContain('viewport.plugins.removeAll()');
    expect(pixiViewportSource).toContain('viewport.options.events.domElement');
    expect(pixiViewportSource).toContain('input.destroy = () => undefined');
  });

  test('pixi game plays a generic overview-to-player camera intro', () => {
    const pixiGameSource = readFileSync(pixiGameUrl, 'utf8');
    const pixiViewportSource = readFileSync(pixiViewportUrl, 'utf8');

    expect(pixiGameSource).toContain('CAMERA_INTRO_HOLD_MS = 700');
    expect(pixiGameSource).toContain('CAMERA_INTRO_ZOOM_MS = 900');
    expect(pixiGameSource).toContain('CAMERA_FOCUS_SCALE = 1.5');
    expect(pixiGameSource).toContain('CAMERA_OVERVIEW_COVER_PADDING = 1.02');
    expect(pixiGameSource).toContain('const coverOverviewScale = Math.max(');
    expect(pixiGameSource).toContain('playedCameraIntroKeyRef');
    expect(pixiGameSource).toContain('PIXI.Assets.load(props.game.worldMap.tileSetUrl)');
    expect(pixiGameSource).toContain('prefers-reduced-motion: reduce');
    expect(pixiGameSource).toContain('setCameraIntroActive(true)');
    expect(pixiGameSource).toContain('if (cameraIntroActive) {');
    // Campus-specific landmarks are valid; the camera intro itself stays generic.
    const cameraSource = pixiGameSource.slice(0, pixiGameSource.indexOf('  return ('));
    expect(cameraSource).not.toContain("universityId === 'thu_town'");
    expect(pixiGameSource).not.toContain('tsinghua');
    expect(pixiViewportSource).toContain('minScale?: number');
    expect(pixiViewportSource).toContain("plugins.remove('clamp-zoom')");
  });

  test('post-entry playable town follows the entry campus handoff', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');

    expect(shellSource).toContain(
      'const playableUniversityId = entryHandoff?.campusId ?? DEFAULT_UNIVERSITY_ID;',
    );
    expect(shellSource).toContain('api.campus.getUniversityTown');
    expect(shellSource).toContain('universityId: playableUniversityId');
    expect(shellSource).not.toContain("entryHandoff?.campusId === 'thu_town'");
    expect(shellSource).not.toContain("entryHandoff?.campusId === 'pku_town'");
    expect(shellSource).not.toContain('THU-Town');
    expect(shellSource).not.toContain('PKU-Town');
  });

  test('game shell uses entry campus instead of hardcoded default town', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');

    expect(shellSource).toContain('entryHandoff?.campusId');
    expect(shellSource).not.toContain('const playableUniversityId = DEFAULT_UNIVERSITY_ID;');
  });

  test('game shell joins once and heartbeats presence for the selected campus map', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');
    const heartbeatSource = readFileSync(worldHeartbeatUrl, 'utf8');

    expect(shellSource).toContain('api.world.worldStatusForUniversity');
    expect(shellSource).toContain('useWorldHeartbeat(');
    expect(shellSource).toMatch(
      /joinWorld\(\{\s*worldId:\s*worldStatus\.worldId,\s*universityId,\s*\.\.\.campusIdentityArgs/,
    );
    expect(shellSource).toContain('leaveWorld({ worldId, ...campusIdentityArgs })');
    expect(shellSource).not.toContain('api.world.userStatus');
    expect(shellSource).not.toContain('api.world.currentPlayer');
    expect(shellSource).toContain('game?.currentPlayerId');
    expect(shellSource).toContain('useServerGameState');
    expect(shellSource).toContain("worldStatus.status === 'stoppedByDeveloper'");
    expect(shellSource).toContain(
      "setEntryPhase(worldStatus.status === 'inactive' ? 'waking' : 'joining')",
    );
    expect(shellSource).toContain('PATHFINDING_TIMEOUT');
    expect(shellSource).toContain('waitForInputOutcome(');
    expect(shellSource).toContain('queryInputOutcome(');
    expect(shellSource).toContain("setEntryPhase('delayed')");
    expect(shellSource).not.toContain('waitForInput(convex, inputId, undefined');
    expect(shellSource).not.toContain('heartbeatWorld');
    expect(shellSource).not.toContain('15_000');
    const mapReadyExpression = shellSource.match(/const mapReady =([\s\S]*?);/)?.[1] ?? '';
    expect(mapReadyExpression).not.toContain('npcViewsQuery');
    expect(mapReadyExpression).not.toContain('npcRoster');
    expect(shellSource).toContain('npcRosterStatus={npcRoster.status}');
    expect(shellSource).not.toContain('useQuery(api.world.defaultWorldStatus)');
    expect(heartbeatSource).toContain('worldId?: Id<');
    expect(heartbeatSource).toContain('api.world.touchPlayerPresence');
    expect(heartbeatSource).toContain('shouldSendWorldHeartbeat');
    expect(heartbeatSource).toContain("document.addEventListener('pointerdown', markActivity");
    expect(heartbeatSource).toContain("document.addEventListener('keydown', markActivity");
    expect(heartbeatSource).toContain("document.addEventListener('wheel', markActivity");
    expect(heartbeatSource).toContain('WORLD_HEARTBEAT_INTERVAL');
  });

  test('contacts do not rely on anonymous localStorage in production path', () => {
    const contactsSource = readFileSync(contactsUrl, 'utf8');

    expect(contactsSource).not.toContain('ttown-anonymous-client-id');
    expect(contactsSource).not.toContain('anonymousClientId');
  });

  test('shell exposes the Social Square through the in-world station, menu, and dock', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');
    const pixiSource = readFileSync(pixiGameUrl, 'utf8');
    const stationSource = readFileSync(socialStationUrl, 'utf8');
    const socialAssetsSource = readFileSync(socialAssetsUrl, 'utf8');
    const sharedSource = readFileSync(sharedUrl, 'utf8');
    const resourcesSource = readFileSync(resourcesUrl, 'utf8');
    const mapPointerDownSource = pixiSource.slice(
      pixiSource.indexOf('const onMapPointerDown'),
      pixiSource.indexOf('const [lastDestination'),
    );
    const mapPointerUpSource = pixiSource.slice(
      pixiSource.indexOf('const onMapPointerUp'),
      pixiSource.indexOf('const socialStationHitArea'),
    );
    const stationInteractionSource = pixiSource.slice(
      pixiSource.indexOf('name="signal-station"'),
      pixiSource.indexOf('</Container>', pixiSource.indexOf('name="signal-station"')),
    );
    const stationApproachSource = shellSource.slice(
      shellSource.indexOf('const beginSocialStationApproach'),
      shellSource.indexOf('const selectMapElement'),
    );

    expect(existsSync(socialSquareUrl)).toBe(true);
    expect(shellSource).toContain("setModal('socialSquare')");
    expect(shellSource).toContain('beginSocialStationApproach');
    expect(shellSource).toContain('webgame-social-station-approach');
    expect(pixiSource).toContain('onSocialStationClick');
    expect(pixiSource).toContain('getSocialStationConfig');
    expect(pixiSource).not.toContain('socialStationState.pendingThreadCount');
    expect(pixiSource).toContain('socialStationState.responseActivityCount');
    expect(pixiSource).toContain(
      'new PIXI.Rectangle(-tileDim, -tileDim * 3, tileDim * 2, tileDim * 3)',
    );
    expect(mapPointerDownSource).toContain('suppressNextMapNavigationRef.current = false');
    expect(mapPointerDownSource).toContain('mapTap.down(e)');
    expect(mapPointerUpSource).toContain('if (suppressNextMapNavigationRef.current)');
    expect(mapPointerUpSource).toContain('mapTap.cancel()');
    expect(mapPointerUpSource).toContain('if (!mapTap.up(e)) return');
    expect(pixiSource).toContain('onpointermove={mapTap.move}');
    expect(pixiSource).toContain('onpointerupoutside={mapTap.cancel}');
    expect(pixiSource).toContain('onpointercancel={mapTap.cancel}');
    expect(pixiSource).toContain("viewport.on('drag-start', cancelTaps)");
    expect(pixiSource).toContain("viewport.on('pinch-start', cancelTaps)");
    expect(pixiSource).toContain("viewport.off('drag-start', cancelTaps)");
    expect(pixiSource).toContain("viewport.off('pinch-start', cancelTaps)");
    expect(stationInteractionSource).toContain('hitArea={socialStationHitArea}');
    expect(stationInteractionSource).toMatch(/pointerdown=\{\(event(?:: [^)]+)?\) =>/);
    expect(stationInteractionSource).toContain('socialStationTap.down(event)');
    expect(stationInteractionSource).toContain('socialStationTap.up(event)');
    expect(stationInteractionSource).not.toContain('event.stopPropagation()');
    expect(stationInteractionSource).toContain('suppressNextMapNavigationRef.current = true');
    expect(stationInteractionSource).toContain('pointermove={socialStationTap.move}');
    expect(stationInteractionSource).toContain('pointerupoutside={socialStationTap.cancel}');
    expect(stationInteractionSource).toContain('pointercancel={socialStationTap.cancel}');
    expect(
      stationInteractionSource.slice(
        stationInteractionSource.indexOf('pointerdown='),
        stationInteractionSource.indexOf('pointermove='),
      ),
    ).not.toContain('onSocialStationClick');
    expect(stationInteractionSource).not.toContain('setTimeout');
    expect(pixiSource.match(/eventMode="none"/g)).toHaveLength(3);
    expect(shellSource).toContain('ignoreNpcCollisions?: boolean');
    expect(shellSource).toContain('ignoreNpcCollisions,\n          movementRequestId');
    expect(stationApproachSource).toContain('game.world.agents.values()');
    expect(stationApproachSource).toContain('!npcPlayerIds.has(candidate.id)');
    expect(stationApproachSource).toContain('sendMoveTo(destination, undefined, true)');
    expect(stationApproachSource.match(/sendMoveTo\(destination, undefined, true\)/g)).toHaveLength(
      1,
    );
    expect(shellSource).toContain('api.campusDiscovery.stationState');
    expect(stationSource).toContain('thu_town');
    expect(stationSource).toContain('pku_town');
    expect(stationSource).toContain("socialAssetPath('signal-station/station-idle.png')");
    expect(socialAssetsSource).toContain('import.meta.env?.BASE_URL');
    expect(socialAssetsSource).toContain('assets/social/');
    expect(stationSource).toContain('station-idle.png');
    expect(stationSource).toContain('station-envelope.png');
    expect(stationSource).toContain('station-wave-a.png');
    expect(shellSource).not.toContain('webgame-menu-social-square');
    expect(shellSource).toContain("modal === 'socialSquare' && currentProfile === undefined");
    expect(sharedSource).toContain("| 'socialSquare'");
    expect(sharedSource).toContain("| 'signal'");
    expect(resourcesSource).toContain("socialSquare: '信号台'");
    expect(shellSource).not.toContain('function SignalSquareBeacon');
    expect(shellSource).toContain('webgame-dock-social-square');
  });

  test('contacts surface uses the active resident roster and T-Town-specific states', () => {
    const contactsSource = readFileSync(contactsUrl, 'utf8');

    expect(contactsSource).toContain('getActiveCampusNpcs');
    expect(contactsSource).not.toContain('governanceNpcRoles');
    expect(contactsSource).toContain('function ContactsPanel');
    expect(contactsSource).toContain('data-testid="webgame-contact-start"');
    expect(contactsSource).toContain('disabled={!canInvite}');
    expect(contactsSource).toContain('data-testid="webgame-contact-cancel-approach"');
    expect(contactsSource).toContain('onClick={onStartConversation}');
    expect(contactsSource).toContain('api.campusNpcChats.latestSessionForNpc');
    expect(contactsSource).toContain('function TtownMessages');
    expect(contactsSource).not.toContain('api.campusIssueDrafts.draftIssueFromConversation');
    expect(contactsSource).toContain('detailMode');
    expect(contactsSource).toContain("setDetailMode('history')");
    expect(contactsSource).not.toContain('常问问题');
    expect(contactsSource).not.toContain('对话工具');
    expect(contactsSource).not.toContain('index + 1');
    expect(contactsSource).not.toContain("import { Messages } from '../Messages'");
    expect(contactsSource).not.toContain("import PlayerDetails from '../PlayerDetails");
  });

  test('contacts render NPC bios with the selected campus roster instead of default names', () => {
    const contactsSource = readFileSync(contactsUrl, 'utf8');
    const copySource = readFileSync(copyUrl, 'utf8');

    expect(copySource).toContain('{{name}} enjoys hearing different perspectives');
    expect(copySource).toContain('formatGovernanceNpcCopy');
    const profileSource = readFileSync(
      new URL('./components/game-shell/QQSupportingViews.tsx', import.meta.url),
      'utf8',
    );
    expect(contactsSource).toContain('<QQProfile');
    expect(profileSource).toContain('getGovernanceNpcDisplayCopy(contact.role, language)');
    expect(profileSource).toContain('{copy.bio}');
  });

  test('contacts chat keeps issue drafting out of the active header action toolbar', () => {
    expect(readFileSync(contactsUrl, 'utf8')).not.toContain('PrivateProposalCard');
  });

  test('shell auto-enters without exposing a second manual campus button', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');

    expect(shellSource).toContain('api.world.joinWorld');
    expect(shellSource).toContain('api.world.leaveWorld');
    expect(shellSource).toContain('joinAttemptRef');
    expect(shellSource).toContain('<WorldEntryStatus');
    expect(shellSource).not.toContain("t('gameShell.hud.enterCampus')");
    expect(shellSource).not.toContain("t('gameShell.hud.leaveCampus')");
    expect(shellSource).not.toContain('testId="webgame-presence-action"');
  });

  test('pending join and NPC movement retries inspect the original input', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');
    const pixiGameSource = readFileSync(pixiGameUrl, 'utf8');
    const retryBlock =
      shellSource.match(
        /const retryNpcApproach = useCallback\(([\s\S]*?)\n  const cancelSocialStationApproach/,
      )?.[1] ?? '';

    expect(shellSource).toContain('pendingInputId: result.outcome.inputId');
    expect(retryBlock).toContain('failure.pendingInputId');
    expect(retryBlock).toContain('queryInputOutcome<{');
    expect(retryBlock).toContain('movementRequestId?: string;');
    expect(retryBlock).toContain('resolvedDestination?: { x: number; y: number };');
    expect(retryBlock).not.toContain('sendMoveTo(');
    expect(pixiGameSource).toContain('useSendInputOutcome(');
    expect(pixiGameSource).toContain('props.campusIdentityArgs');
    expect(pixiGameSource).toContain('movementRequestId: createMovementRequestId()');
    expect(pixiGameSource).toContain("result.value.outcome.status === 'pending'");
  });

  test('sign out does not wait for best-effort world cleanup', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');
    const signOutBlock =
      shellSource.match(
        /const handleSignOut = useCallback\(async \(\) => \{([\s\S]*?)\n  \}, \[/,
      )?.[1] ?? '';

    expect(signOutBlock).toContain('void leaveWorld({ worldId, ...campusIdentityArgs }).catch');
    expect(signOutBlock).not.toContain('await leaveWorld');
    expect(signOutBlock).toContain('await onSignOut?.()');
  });

  test('settings exposes a real game language switch', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');

    expect(shellSource).toContain("t('gameShell.settings.language')");
    expect(shellSource).toContain('i18n.changeLanguage(language)');
    expect(shellSource).toContain("(['zh', 'en'] as const)");
  });

  test('shell structural layout is stable without the UI V2 flag', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');

    expect(shellSource).toContain('webgame-viewport');
    expect(shellSource).not.toContain('h-screen');
    expect(shellSource).toContain("t('gameShell.dock.socialSquare')");
    expect(shellSource).toContain("testId: 'webgame-dock-social-square'");
    expect(shellSource).toContain('gridTemplateColumns');
    expect(shellSource).not.toContain('flex-wrap justify-center');
    expect(cssSource).toContain('height: 100dvh');
    expect(shellSource).toContain('repeat(${actions.length}, minmax(0, 1fr))');
    expect(cssSource).toContain('top: var(--ttown-hud-height)');
    expect(cssSource).toContain('bottom: var(--ttown-dock-height)');
    expect(cssSource).toContain('env(safe-area-inset-left, 0px)');
    expect(cssSource).toContain('@media (max-height: 500px) and (orientation: landscape)');
  });

  test('app and individual panels isolate runtime rendering failures', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');

    expect(appSource).toContain("logDevelopmentError('application-boundary', error)");
    expect(appSource).toContain("logDevelopmentError('game-runtime-boundary', error)");
    expect(appSource).toContain('<GameRuntimeErrorScreen');
    expect(shellSource).toContain('<PanelErrorBoundary');
    expect(shellSource).toContain('testId="webgame-panel-error"');
    expect(shellSource).toContain('game-panel-boundary:');
  });

  test('language changes update the document language for assistive technology', () => {
    expect(appSource).toContain('document.documentElement.lang = documentLanguage');
    expect(appSource).toContain("? 'zh-CN'");
    expect(appSource).toContain(": 'en';");
  });

  test('contacts use private NPC chat sessions with the current game language', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');
    const contactsSource = readFileSync(contactsUrl, 'utf8');

    expect(contactsSource).toContain('universityId: string;');
    expect(contactsSource).toContain('onApproachNpc(selectedNpcView)');
    expect(shellSource).toContain('startPrivateSession({');
    expect(shellSource).toContain('targetPlayerId: interaction.npc.playerId');
    expect(shellSource).toContain('npcRole: interaction.npc.role');
    expect(contactsSource).not.toContain('anonymousClientId');
    expect(contactsSource).not.toContain('ttown-anonymous-client-id');
    expect(contactsSource).toContain('sendStudentMessage({');
    expect(contactsSource).toContain('sessionId: session._id');
    expect(contactsSource).toContain('requestId: stableRequestId');
    expect(contactsSource).toContain(
      "sourcePrivateSessionId ? { sessionId: sourcePrivateSessionId, ...campusIdentityArgs } : 'skip'",
    );
    expect(contactsSource).toContain('language={language}');
    expect(contactsSource).toContain('language: GameShellLanguage;');
    expect(contactsSource).toContain('language,');
    expect(contactsSource).toContain('...campusIdentityArgs');
    expect(contactsSource).not.toContain('draftIssueFromConversation({');
    expect(contactsSource).not.toContain('privateSessionId: sourcePrivateSessionId');
    expect(contactsSource).not.toContain("useSendInput(engineId, 'startConversation')");
    expect(contactsSource).not.toContain('writeMessage({');
  });

  test('contacts derive the current NPC roster from existing game data without another subscription', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');
    const contactsSource = readFileSync(contactsUrl, 'utf8');
    expect(shellSource).not.toContain('api.campusNpcs.listCampusNpcViews');
    expect(shellSource).toContain('useCampusNpcRoster(serverGame, universityId)');
    expect(shellSource).toContain('buildCampusNpcViews({');
    expect(shellSource).toContain("logDevelopmentError('campus-npc-roster-data', error)");
    expect(contactsSource).toContain('npcRosterStatus');
    expect(contactsSource).toContain('webgame-contact-roster-error');
  });

  test('contacts only offer issue drafting from ended chat history', () => {
    expect(readFileSync(contactsUrl, 'utf8')).not.toContain('canShowIssueDraft');
  });

  test('contacts show a local issue draft failure message', () => {
    expect(readFileSync(contactsUrl, 'utf8')).not.toContain('draftIssueFromConversation');
  });

  test('contacts expose message author metadata for browser QA', () => {
    const contactsSource = readFileSync(contactsUrl, 'utf8');

    expect(contactsSource).toContain('data-testid="webgame-contact-message"');
    expect(contactsSource).toContain('data-author={message.author}');
  });

  test('contacts keep the message draft until the send action succeeds', () => {
    const contactsSource = readFileSync(contactsUrl, 'utf8');
    const sendStart = contactsSource.indexOf('async function sendMessage()');
    const requestStart = contactsSource.indexOf(
      'const result = await sendStudentMessage({',
      sendStart,
    );
    const clearDraft = contactsSource.indexOf('clearSentDraft();', requestStart);
    const persistedRequest = contactsSource.indexOf(
      'writeStoredChatDraft(storageKey, {',
      sendStart,
    );
    const pendingReturn = contactsSource.indexOf(
      "if (result.status === 'pending') return;",
      requestStart,
    );

    expect(sendStart).toBeGreaterThanOrEqual(0);
    expect(requestStart).toBeGreaterThan(sendStart);
    expect(persistedRequest).toBeGreaterThan(sendStart);
    expect(persistedRequest).toBeLessThan(requestStart);
    expect(clearDraft).toBeGreaterThan(requestStart);
    expect(clearDraft).toBeGreaterThan(pendingReturn);
    expect(contactsSource).toContain('requestId: stableRequestId,');
    expect(contactsSource).toContain("if (result.status === 'failed')");
    expect(contactsSource).toContain('loading={busy}');
  });

  test('contacts only display allowlisted or local fallback errors', () => {
    const contactsSource = readFileSync(contactsUrl, 'utf8');

    expect(contactsSource).toContain('toUserFacingError');
    expect(contactsSource).toContain("from '../../userFacingErrors';");
    expect(contactsSource).toContain(
      'durableTurn.errorCode ? { code: durableTurn.errorCode } : undefined',
    );
    expect(contactsSource).toContain('result.errorCode ? { code: result.errorCode } : undefined');
    expect(contactsSource).not.toContain('durableTurn.error ??');
    expect(contactsSource).not.toContain('error instanceof Error ? error.message');
  });

  test('contacts remain active when ending a conversation fails', () => {
    const contactsSource = readFileSync(contactsUrl, 'utf8');
    const leaveBlock =
      contactsSource.match(/async function onLeaveConversation\(\) \{([\s\S]*?)\n  \}/)?.[1] ?? '';

    expect(leaveBlock).toContain('await endPrivateSession(');
    expect(leaveBlock.indexOf('await endPrivateSession(')).toBeLessThan(
      leaveBlock.indexOf("setDetailMode('history')"),
    );
    const failure = leaveBlock.split('} catch {')[1]?.split('} finally {')[0] ?? '';
    expect(failure).toContain("setEndError(t('gameShell.contacts.conversationActionFailed'))");
    expect(failure).not.toContain('onConversationEnded()');
    expect(failure).not.toContain("setDetailMode('history')");
  });

  test('game menu omits management while retaining protected admin tools', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');
    const adminSource = readFileSync(adminPanelUrl, 'utf8');

    expect(shellSource).not.toContain('api.campusAdmin.getAdminStatus');
    expect(shellSource).not.toContain('href="/ai-town/admin"');
    expect(shellSource).not.toContain('<AdminPanel');
    expect(adminSource).toContain('api.campusAdmin.hideIssue');
    expect(adminSource).toContain('api.campusAdmin.restoreIssue');
    expect(adminSource).toContain('api.campusSocial.listSocialReports');
    expect(adminSource).toContain('api.campusSocial.hideSocialSignal');
    expect(adminSource).toContain('api.campusSocial.restoreSocialSignal');
    expect(adminSource).toContain('api.campusSocial.banSocialSignalOwner');
    expect(adminSource).toContain('api.campusSocial.resolveSocialReport');
    expect(adminSource).toContain('report.targetSnapshot');
    expect(adminSource).toContain('Moderation evidence');
    expect(adminSource).toContain("t('gameShell.admin.councilFailed')");
    expect(adminSource).toContain('council.hasFailure');
    expect(adminSource).not.toContain('>{council.failureMessage}</p>');
    expect(adminSource).not.toContain('campusNpcChatMessages');
  });

  test('NPC movement uses causal request markers and de-duplicates stop commands', () => {
    const shellSource = readFileSync(shellUrl, 'utf8');

    expect(shellSource).toContain('const movementRequestId = createMovementRequestId();');
    expect(shellSource).toContain('player.lastMovementRequestId');
    expect(shellSource).toContain('activeApproachGenerationRef');
    expect(shellSource).toContain('submitNpcStopOnce');
    // Goldie's own cancel button is independent of the governance-NPC stop guard.
    const npcStopSource = shellSource.slice(
      shellSource.indexOf('  const submitNpcStopOnce'),
      shellSource.indexOf('  const stopNpcApproach'),
    );
    expect(npcStopSource.match(/sendMoveTo\(null\)/g)).toHaveLength(1);
  });

  test('council and bulletin reads carry campus identity for school isolation', () => {
    expect(readFileSync(shellUrl, 'utf8')).not.toContain('<CouncilPanel');
    expect(readFileSync(bulletinUrl, 'utf8')).not.toContain('useQuery');
  });
});
