import { readFileSync } from 'node:fs';

const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
const entryFlowSource = readFileSync(
  new URL('./components/entry/EntryFlow.tsx', import.meta.url),
  'utf8',
);
const visitorShellSource = readFileSync(
  new URL('./components/VisitorWorldShell.tsx', import.meta.url),
  'utf8',
);
const resourcesSource = readFileSync(new URL('./i18n/resources.ts', import.meta.url), 'utf8');

describe('exhibition public Visitor entry integration', () => {
  test('keeps the exhibition route behind the exact public Visitor build flag', () => {
    expect(appSource).toContain(
      "const publicVisitorEnabled = import.meta.env.VITE_TTOWN_PUBLIC_VISITOR === 'true';",
    );
    expect(appSource).toContain(
      'onEnterPublicVisitor={publicVisitorEnabled ? enterPublicVisitor : undefined}',
    );
    expect(entryFlowSource).toContain('onEnterPublicVisitor?:');
    expect(entryFlowSource).toContain("label={t('entry.invitedEntry')}");
  });

  test('maps only the open THU preview into a public Visitor campus', () => {
    const mapping = entryFlowSource.slice(
      entryFlowSource.indexOf('function publicVisitorCampusIdForPreview'),
      entryFlowSource.indexOf('type EntryScreen'),
    );

    expect(mapping).toContain("previewId === 'thu-town'");
    expect(mapping).toContain("return 'thu_town'");
    expect(mapping).not.toContain("previewId === 'pku-town'");
    expect(mapping).not.toContain("return 'pku_town'");
    expect(mapping).toContain('return null');
    expect(mapping).not.toContain('window.location');
    expect(mapping).not.toContain('redirect');
  });

  test('renders the existing live town shell without a separate exhibition shell', () => {
    const publicBranch = appSource.slice(
      appSource.indexOf('publicVisitorEnabled &&'),
      appSource.indexOf('if (profileEditRequested || !entryHandoff'),
    );

    expect(publicBranch).toContain('<VisitorWorldShell');
    expect(publicBranch).toContain('mode="public"');
    expect(publicBranch).toContain('campusId={activePublicVisitorCampusId}');
    expect(publicBranch).toContain('onRequestAuthentication=');
    expect(publicBranch).not.toContain('PublicVisitorWorldShell');
    expect(publicBranch).not.toContain('<ConvexEntryGate');
  });

  test('lets signed-in users enter the public campus when no registered handoff is active', () => {
    expect(appSource).toContain('const mayRenderPublicVisitor = !entryHandoff;');
    expect(appSource).not.toContain(
      "sessionStatus === 'authenticated' && isSimulatedAuthEnabled() && !entryHandoff",
    );
  });

  test('opens the existing authentication choice after a participation intent', () => {
    expect(appSource).toContain('savePublicVisitorBetaApplicationIntent(campusId)');
    expect(appSource).toContain('startAuthenticationFromPublicVisitor={');
    expect(entryFlowSource).toContain(
      "startAuthenticationFromPublicVisitor ? 'auth_choice' : 'landing'",
    );
    expect(entryFlowSource).toContain('<EmailGateScreen');
    expect(entryFlowSource).toContain('<AuthScreen');
  });

  test('uses the verified registered campus and only carries a boolean questionnaire request', () => {
    const visitorHandoff = entryFlowSource.slice(
      entryFlowSource.indexOf("persistedEntryState.recommendedNextScreen === 'visitor'"),
      entryFlowSource.indexOf('if (persistedEntryState.profile &&'),
    );

    expect(visitorHandoff).toContain('campusId: persistedEntryState.campusId');
    expect(visitorHandoff).toContain('verifiedEmail: persistedEntryState.verifiedEmail');
    expect(visitorHandoff).toContain('openBetaApplication: Boolean(publicVisitorIntent)');
    expect(visitorHandoff).not.toContain('campusId: publicVisitorIntent.campusId');
    expect(appSource).toContain("initialOverlay={entryHandoff.openBetaApplication ? 'application' : null}");
    expect(visitorShellSource).toContain("props.mode === 'registered'");
    expect(visitorShellSource).toContain('(props.initialOverlay ?? null)');
  });

  test('keeps the original enter copy and defers account entry until participation', () => {
    expect(resourcesSource).toContain("invitedEntry: 'Click to Enter'");
    expect(resourcesSource).toContain("signInOrRegister: 'Sign in / Register'");
    expect(resourcesSource).toContain("invitedEntry: '点击进入'");
    expect(resourcesSource).toContain("signInOrRegister: '登录 / 注册'");
    const landingSource = entryFlowSource.slice(
      entryFlowSource.indexOf('function LandingScreen'),
      entryFlowSource.indexOf('function CampusCardButton'),
    );
    expect(landingSource).not.toContain('signInOrRegister');
    expect(landingSource).not.toContain('visitCampus');
  });
});
