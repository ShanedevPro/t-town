import { readFileSync } from 'node:fs';

const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
const visitorShellSource = readFileSync(
  new URL('./components/VisitorWorldShell.tsx', import.meta.url),
  'utf8',
);
const pixiGameSource = readFileSync(new URL('./components/PixiGame.tsx', import.meta.url), 'utf8');
const pixiViewportSource = readFileSync(
  new URL('./components/PixiViewport.tsx', import.meta.url),
  'utf8',
);
const playerSource = readFileSync(new URL('./components/Player.tsx', import.meta.url), 'utf8');
const worldSource = readFileSync(new URL('../convex/world.ts', import.meta.url), 'utf8');
const applicationSource = readFileSync(
  new URL('../convex/campusBetaApplications.ts', import.meta.url),
  'utf8',
);
const registrationSource = readFileSync(
  new URL('../convex/campusInvites.ts', import.meta.url),
  'utf8',
);

describe('registered visitor mode', () => {
  test('routes registered visitors through the shared live preview shell and reacts to invite changes', () => {
    expect(appSource).toContain("entryHandoff.accessMode === 'visitor'");
    expect(appSource).toContain('<VisitorWorldShell');
    expect(appSource).toContain("liveEntryState.accessMode === 'visitor'");
    expect(appSource).toContain("liveEntryState.accessMode === 'full'");
  });

  test('reads only a sanitized live world without joining or creating presence', () => {
    expect(visitorShellSource).toContain('api.world.visitorWorldStatusForUniversity');
    expect(visitorShellSource).toContain('useVisitorServerGameState');
    expect(visitorShellSource).not.toContain('api.world.joinWorld');
    expect(visitorShellSource).not.toContain('api.world.leaveWorld');
    expect(visitorShellSource).not.toContain('useWorldHeartbeat');
    expect(visitorShellSource).not.toContain('getCurrentStudentProfile');
    expect(visitorShellSource).not.toContain('campusNpcChats');
    expect(visitorShellSource).not.toContain('campusSocial');
  });

  test('visitor world queries require a verified campus actor but not a beta invitation', () => {
    const visitorQueries =
      worldSource.slice(
        worldSource.indexOf('export const visitorWorldStatusForUniversity'),
        worldSource.indexOf('export const worldStatusForUniversityInternal'),
      ) +
      worldSource.slice(
        worldSource.indexOf('export const visitorWorldState'),
        worldSource.indexOf('export const previousConversation'),
      );
    expect(visitorQueries).toContain('requireCampusActor');
    expect(visitorQueries).toContain('loadVisitorWorld');
    expect(visitorQueries).not.toContain('requireInvitedCampusActor');
    expect(visitorQueries).toContain("description: ''");
    expect(visitorQueries).toContain("identity: ''");
    expect(visitorQueries).toContain("plan: ''");
  });

  test('starts at the normal cover-scale overview, allows browsing, and displays public names', () => {
    expect(visitorShellSource).toContain('viewMode="visitor-overview"');
    expect(visitorShellSource).toContain('backgroundColor: 0x77aa55');
    expect(pixiGameSource).toContain("props.viewMode === 'visitor-overview'");
    expect(pixiGameSource).toContain('interactive');
    expect(pixiGameSource).not.toContain('interactive={!visitorOverview}');
    expect(pixiGameSource).toContain('const visitorOverviewScale = cameraOverviewScale;');
    expect(pixiGameSource).not.toContain('const containOverviewScale = Math.min(');
    expect(pixiViewportSource).toContain('applyInteractionPlugins');
    expect(pixiViewportSource).toContain("['drag', 'pinch', 'wheel', 'decelerate']");
    expect(playerSource).toContain('showNameLabel');
  });

  test('keeps the plain blackboard entrance and public supporter panel available to visitors', () => {
    expect(visitorShellSource).toContain('usePublicSponsorCampaigns');
    expect(visitorShellSource).toContain('sponsorBoardEnabled={sponsorBoardEnabled}');
    expect(visitorShellSource).toContain('onOpenSponsorBoard={openSponsorBoard}');
    expect(visitorShellSource).toContain("overlay === 'sponsors'");
    expect(visitorShellSource).toContain('<SponsorPanel');
  });

  test('gates map and dock operations to one account-bound application flow', () => {
    expect(visitorShellSource).toContain('onLockedInteraction={openGate}');
    expect(visitorShellSource).toContain('onSocialStationClick={openGate}');
    expect(visitorShellSource).toContain('setSelectedElement={openGate}');
    expect(visitorShellSource).toContain('<VisitorDock onAction={handleDockAction}');
    expect(visitorShellSource).toContain("testId: 'visitor-dock-social-square'");
    expect(visitorShellSource).toContain("action === 'socialSquare'");
    expect(visitorShellSource).toContain('if (!isPublic)');
    expect(visitorShellSource).toContain('getMyApplicationStatus');
    expect(visitorShellSource).toContain('submitAuthenticatedApplication');
    expect(applicationSource).toContain('findLatestApplicationForActor');
    expect(applicationSource).toContain('alreadySubmitted: true');
  });

  test('campus registration eligibility no longer depends on a beta invitation', () => {
    const eligibilitySource = registrationSource.slice(
      registrationSource.indexOf('export const checkRegistrationEligibility'),
      registrationSource.indexOf('export const importInvites'),
    );
    expect(eligibilitySource).toContain("classification.status === 'supported'");
    expect(eligibilitySource).not.toContain('readCampusInviteAccess');
  });
});
