import { readFileSync } from 'node:fs';
import {
  DEFAULT_ENTRY_PREVIEW_ID,
  FIRST_BATCH_ENTRY_PREVIEW_IDS,
  ENTRY_PREVIEW_GROUPS,
  ENTRY_PREVIEWS,
  VISIBLE_ENTRY_PREVIEWS,
} from './components/entry/entryPreviews.ts';

const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
const mainSource = readFileSync(new URL('./main.tsx', import.meta.url), 'utf8');
const i18nSource = readFileSync(new URL('./i18n/index.ts', import.meta.url), 'utf8');
const languageSwitcherSource = readFileSync(
  new URL('./components/entry/LanguageSwitcher.tsx', import.meta.url),
  'utf8',
);
const entryFlowSource = readFileSync(
  new URL('./components/entry/EntryFlow.tsx', import.meta.url),
  'utf8',
);
const characterWizardSource = readFileSync(
  new URL('./components/entry/CharacterWizard.tsx', import.meta.url),
  'utf8',
);
const gameShellSource = readFileSync(
  new URL('./components/GameShell.tsx', import.meta.url),
  'utf8',
);
const visitorShellSource = readFileSync(
  new URL('./components/VisitorWorldShell.tsx', import.meta.url),
  'utf8',
);

describe('entry flow productization shell', () => {
  const newPreviewIds = [
    'harvard-town',
    'stanford-town',
    'mit-town',
    'oxford-town',
    'cambridge-town',
    'bnu-town',
    'bit-town',
    'bjtu-town',
    'uibe-town',
    'cufe-town',
  ];

  test('boots i18n once before rendering the React app', () => {
    expect(mainSource).toContain("import './i18n/index.ts';");
    expect(i18nSource).toContain('i18next-browser-languagedetector');
    expect(i18nSource).toContain('initReactI18next');
    expect(i18nSource).toContain("fallbackLng: 'zh'");
    expect(i18nSource).toContain("order: ['localStorage', 'navigator']");
    expect(i18nSource).toContain("lookupLocalStorage: 'ttown:language:v2'");
  });

  test('wraps the current game behind the productized entry flow', () => {
    expect(appSource).toContain('<EntryFlow');
    expect(appSource).toContain(
      "const GameShell = lazy(() => import('./components/GameShell.tsx'));",
    );
    expect(appSource).toContain('<Suspense');
    expect(appSource).toContain('<GameShell');
    expect(appSource).not.toContain('onOpenHelp');
    expect(appSource).toContain('entryHandoff={entryHandoff}');
    expect(entryFlowSource).toContain('onEnterGame');
    expect(entryFlowSource).toContain('campusId');
    expect(entryFlowSource).toContain('accessMode');
  });

  test('keeps canonical campus names stable while language labels switch', () => {
    expect(entryFlowSource).toContain('LanguageSwitcher');
    expect(ENTRY_PREVIEWS.map((preview) => preview.label)).toContain('THU-Town');
    expect(ENTRY_PREVIEWS.map((preview) => preview.label)).toContain('PKU-Town');
    expect(entryFlowSource).toContain('<LanguageSwitcher />');
    expect(languageSwitcherSource).toContain("(['zh', 'en'] as const)");
    expect(languageSwitcherSource).toContain('i18n.changeLanguage');
  });

  test('includes supported and unsupported campus entry states', () => {
    expect(entryFlowSource).toContain('classifyVerifiedEmail(email, registry)');
    expect(entryFlowSource).not.toContain('classifyVerifiedEmail(email)');
    expect(entryFlowSource).not.toContain("t('entry.demoUnsupported')");
    expect(entryFlowSource).toContain('campus_not_ready');
    expect(entryFlowSource).toContain("t('campus.requestCampus')");
  });

  test('links the profile disclosure to the beta terms and privacy notice', () => {
    expect(entryFlowSource).toContain('beta-privacy.html');
    expect(entryFlowSource).toContain("t('profile.betaPrivacyLink')");
    expect(entryFlowSource).toContain("import.meta.env.BASE_URL.replace(/\\/?$/, '/')");
    expect(gameShellSource).toContain("import.meta.env.BASE_URL.replace(/\\/?$/, '/')");
  });

  test('uses a T-Town custom auth shell when a Clerk publishable key is configured', () => {
    expect(entryFlowSource).toContain('VITE_CLERK_PUBLISHABLE_KEY');
    expect(entryFlowSource).not.toContain('import { SignIn');
    expect(entryFlowSource).not.toContain('<SignIn');
    expect(entryFlowSource).not.toContain('<SignUp');
    expect(entryFlowSource).not.toContain('ClerkAuthPanel');
    expect(entryFlowSource).toContain('useSignIn');
    expect(entryFlowSource).toContain('useSignUp');
    expect(entryFlowSource).toContain('beginSignUp');
    expect(entryFlowSource).toContain('beginSignIn');
    expect(entryFlowSource).toContain('useUser');
    expect(entryFlowSource).toContain('resolveClerkEntrySession');
  });

  test('keeps the Clerk session observer mounted beyond the hosted auth panel', () => {
    expect(entryFlowSource).toContain('ClerkSessionObserver');
    expect(entryFlowSource).toContain('resolveClerkEntrySession');
    expect(entryFlowSource).toContain('email_not_supported');
  });

  test('filters registration emails before showing Clerk signup and keeps sign out visible', () => {
    expect(entryFlowSource).toContain('EmailGateScreen');
    expect(entryFlowSource).toContain('resolveRegistrationEmailGate');
    expect(entryFlowSource).toContain('EmailNotSupportedScreen');
    expect(entryFlowSource).toContain('ClerkSignOutButton');
    expect(entryFlowSource).toContain('registrationEmail');
    expect(entryFlowSource).toContain('signOut');
    expect(appSource).toContain('checkRegistrationEligibility');
    expect(entryFlowSource).toContain('onCheckEligibility');
  });

  test('requires account registration before the visitor can submit a bound beta application', () => {
    expect(entryFlowSource).toContain('BetaApplicationScreen');
    expect(entryFlowSource).not.toContain('testId="entry-apply-beta"');
    expect(entryFlowSource).toContain('BETA_PRIVACY_CONSENT_VERSION');
    expect(appSource).toContain('VisitorWorldShell');
    expect(appSource).toContain('api.campusBetaApplications.submitAuthenticatedApplication');
    expect(appSource).toContain('const { email: _verifiedEmail, ...application } = input');
    expect(appSource).not.toContain('resolveBetaApplicationApiUrl');
    expect(appSource).not.toContain('submitBetaApplication(apiUrl');
    expect(visitorShellSource).toContain('submitAuthenticatedApplication');
    expect(visitorShellSource).toContain('initialEmail={verifiedEmail}');
    expect(visitorShellSource).toContain('emailReadOnly');
  });

  test('includes custom email-code and forgot-password recovery screens', () => {
    expect(entryFlowSource).toContain('forgot_password');
    expect(entryFlowSource).toContain('completeSignUp');
    expect(entryFlowSource).toContain('completeSignInEmailCode');
    expect(entryFlowSource).toContain('beginForgotPassword');
    expect(entryFlowSource).toContain('completeForgotPassword');
    expect(entryFlowSource).toContain("t('entry.forgotPassword')");
  });

  test('provides Clerk bot protection in the custom registration form', () => {
    expect(entryFlowSource).toContain('id="clerk-captcha"');
    expect(entryFlowSource).toContain('{isRegister && (');
    expect(entryFlowSource).toContain("aria-label={t('entry.botProtection')}");
  });

  test('persists profile and campus-request actions when Convex is configured', () => {
    expect(appSource).toContain('api.campusEntry');
    expect(appSource).toContain('useConvexAuth');
    expect(appSource).toContain('<ClerkConvexEntryGate');
    expect(appSource).toContain('<PersistedConvexEntryGate');
    expect(appSource).toContain('entryStateStatus="ready"');
    expect(appSource).toContain('campusEntry.getEntryState');
    expect(appSource).toContain('campusEntry.saveCampusProfile');
    expect(appSource).toContain('campusEntry.requestCampus');
    expect(entryFlowSource).toContain('onResolveEntryState');
    expect(entryFlowSource).toContain("entryStateStatus === 'loading'");
    expect(entryFlowSource).toContain("entryStateStatus === 'unavailable'");
    expect(entryFlowSource).toContain(
      "persistedEntryState.recommendedNextScreen === 'campus_not_ready'",
    );
    expect(entryFlowSource).toContain('persistedEntryState.profile &&');
    expect(entryFlowSource).toContain('!profileEditRequested');
    expect(entryFlowSource).toContain('onSaveCampusProfile');
    expect(entryFlowSource).toContain('onRequestCampus');
  });

  test('lets browser QA override no-Clerk identity without pre-filling a real nickname', () => {
    expect(entryFlowSource).toContain('VITE_TTOWN_QA_EMAIL');
    expect(entryFlowSource).toContain('VITE_TTOWN_QA_TOKEN_IDENTIFIER');
    expect(entryFlowSource).not.toContain('VITE_TTOWN_QA_NICKNAME');
    expect(entryFlowSource).toContain(
      "const demoSupportedEmail = import.meta.env.VITE_TTOWN_QA_EMAIL ?? '';",
    );
    expect(entryFlowSource).toContain('function getDemoAuthTokenIdentifier(email: string)');
    expect(entryFlowSource).toContain('onComplete(email, getDemoAuthTokenIdentifier(email)');
    expect(entryFlowSource).toContain('registrationEmail || demoSupportedEmail');
    expect(entryFlowSource).toContain('setEmail(demoSupportedEmail)');
    expect(entryFlowSource).toContain('demoSupportedEmail &&');
    expect(entryFlowSource).not.toContain("'School of Computer Science'");
  });

  test('keeps validation failures recoverable inside the character wizard', () => {
    expect(characterWizardSource).toContain('setError(copy.saveError)');
    expect(characterWizardSource).toContain('role="alert"');
    expect(characterWizardSource).toContain("setError('')");
  });

  test('matches the backend nickname limit and keeps appearance selection compact', () => {
    expect(characterWizardSource).toContain('maxLength={40}');
    expect(characterWizardSource).toContain('{draft.nickname.length} / 40');
    expect(characterWizardSource).toContain(
      'studentPresets.slice(appearancePage * 4, appearancePage * 4 + 4)',
    );
  });

  test('sanitizes Convex entry errors while preserving Clerk form feedback', () => {
    expect(entryFlowSource).toContain(
      "import { toUserFacingError } from '../../userFacingErrors';",
    );
    expect(entryFlowSource.match(/toUserFacingError\(error,/g)?.length).toBeGreaterThanOrEqual(2);
    expect(entryFlowSource).toMatch(
      /getClerkErrorMessage\(\s*error,\s*t\('entry.authError'\),\s*\(key\) => t\(key\),\s*mode === 'login' && phase === 'credentials'/,
    );
    expect(entryFlowSource).not.toContain('error instanceof Error ? error.message');
    expect(characterWizardSource).not.toContain('error.message');
  });

  test('gives Clerk and Convex a bounded session synchronization window', () => {
    expect(entryFlowSource).toContain('const CLERK_CONVEX_AUTH_GRACE_MS = 15_000;');
    expect(entryFlowSource).toContain("screen !== 'entry_loading'");
    expect(entryFlowSource).toContain("entryStateStatus === 'ready'");
    expect(entryFlowSource).toContain('}, CLERK_CONVEX_AUTH_GRACE_MS);');
    expect(entryFlowSource).toContain(
      "if (entryStateStatus === 'unavailable') {\n        // Clerk can become ready",
    );
    expect(entryFlowSource).not.toContain(
      "if (entryStateStatus === 'unavailable') {\n        setEmailError(t('entry.authError'));",
    );
    expect(entryFlowSource).toContain('onRetry={retryEntryState}');
    expect(entryFlowSource).toContain(
      'onUseAnotherEmail={clerkConfigured ? resetEntryState : undefined}',
    );
  });

  test('uses role-aware wizard steps and the shared student preset catalog', () => {
    expect(entryFlowSource).toContain('profileEditRequested');
    expect(characterWizardSource).toContain('characterSteps(draft.profileRole)');
    expect(characterWizardSource).toContain('changeCharacterRole');
    expect(characterWizardSource).toContain('studentPresets');
    expect(entryFlowSource).not.toContain("options={['undergraduate', 'master', 'phd', 'staff'");
  });

  test('progressively discloses profile fields without defaulting everyone to engineering', () => {
    expect(characterWizardSource).toContain("initial?.academicField ?? 'unspecified'");
    expect(characterWizardSource).toContain("step === 'details'");
    expect(characterWizardSource).toContain("academicField: 'unspecified'");
    expect(characterWizardSource).not.toContain("'engineering'");
    expect(entryFlowSource).not.toContain("entryState.profile?.academicField ?? 'engineering'");
  });

  test('collects optional department and major text plus an explicit academic field select', () => {
    expect(characterWizardSource).toContain('schoolOrDepartment');
    expect(characterWizardSource).toContain('maxLength={100}');
    expect(characterWizardSource).toContain('value={draft.academicField}');
    expect(characterWizardSource).toContain('<option value="unspecified">');
    expect(entryFlowSource).toContain('residentialCollege: nextProfile.residentialCollege');
  });

  test('keeps unsupported campuses on the waitlist without guest entry buttons', () => {
    expect(entryFlowSource).toContain('CampusNotReadyScreen');
    expect(entryFlowSource).toContain("t('campus.requestCampus')");
    expect(entryFlowSource).not.toContain('onVisitThu');
    expect(entryFlowSource).not.toContain('onVisitPku');
    expect(entryFlowSource).not.toContain('enterGuestCampus');
  });

  test('uses first-batch scenery without gating the shared landing action', () => {
    expect(FIRST_BATCH_ENTRY_PREVIEW_IDS).toEqual([
      'thu-town',
      'pku-town',
      'blcu-town',
      'bjfu-town',
      'beihang-town',
      'ustb-town',
    ]);
    expect(entryFlowSource).toContain('EntryBackdrop');
    expect(entryFlowSource).toContain(
      "<CampusCardButton label={t('entry.invitedEntry')} onEnter={onAuthenticate} />",
    );
    expect(entryFlowSource).not.toContain('selectedCampusUnavailable');
    expect(entryFlowSource).not.toContain('CampusUnavailablePreview');
    expect(entryFlowSource).not.toContain('CampusSelector');
  });

  test('uses a full-screen card-first landing before auth choices', () => {
    expect(entryFlowSource).toContain('auth_choice');
    expect(entryFlowSource).toContain('CampusCardButton');
    expect(entryFlowSource).toContain("entryAssetPath('campus-card.webp')");
    expect(entryFlowSource).toContain('w-[min(40vw,160px)]');
    expect(entryFlowSource).toContain('sm:w-[min(14vw,180px)]');
    expect(entryFlowSource).toContain('group grid min-h-[44px] place-items-center gap-2');
    expect(entryFlowSource).not.toContain('absolute top-full');
    expect(entryFlowSource).not.toContain('absolute -bottom-2');
    expect(entryFlowSource).not.toContain('scale-[1.03]');
    expect(entryFlowSource).toContain('entry-backdrop');
    expect(entryFlowSource).toContain("t('entry.invitedEntry')");
    expect(entryFlowSource).toContain('overflow-y-auto');
    expect(entryFlowSource).not.toContain('min-h-screen overflow-hidden');
    expect(entryFlowSource).not.toContain('lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,.75fr)]');
  });

  test('retains the artwork catalog while the landing uses a fixed first batch', () => {
    expect(DEFAULT_ENTRY_PREVIEW_ID).toBe('thu-town');
    expect(VISIBLE_ENTRY_PREVIEWS.map((preview) => preview.id)).not.toContain('ttown');
    expect(VISIBLE_ENTRY_PREVIEWS.map((preview) => preview.id)).toEqual([
      'thu-town',
      'pku-town',
      'bjfu-town',
      'ustb-town',
      'beihang-town',
      'cau-town',
      'blcu-town',
      'ruc-town',
      'bupt-town',
      'cugb-town',
      'harvard-town',
      'stanford-town',
      'mit-town',
      'oxford-town',
      'cambridge-town',
      'bnu-town',
      'bit-town',
      'bjtu-town',
      'uibe-town',
      'cufe-town',
    ]);
    expect(entryFlowSource).toContain('selectedPreview');
    expect(entryFlowSource).toContain("'thu_town'");
    expect(entryFlowSource).toContain("'pku_town'");
    expect(entryFlowSource).toContain('FIRST_BATCH_ENTRY_PREVIEW_IDS');
    expect(entryFlowSource).not.toContain('onSelectPreview');
    expect(entryFlowSource).not.toContain('previewsByGroup.map');
    expect(entryFlowSource).not.toContain('aria-label={t(group.labelKey)}');
    expect(entryFlowSource).not.toContain('grid-cols-[minmax(120px,1.1fr)_minmax(110px,.9fr)]');
    expect(entryFlowSource).not.toContain('min-h-[78px]');
    expect(entryFlowSource).not.toContain('0{index + 1}');
  });

  test('keeps preview lookup explicit instead of relying on unsafe record assertions', () => {
    expect(entryFlowSource).toContain('function getEntryPreview');
    expect(entryFlowSource).toContain('Missing entry preview');
    expect(entryFlowSource).not.toContain('Object.fromEntries');
    expect(entryFlowSource).not.toContain('as Record<EntryPreviewId');
    expect(entryFlowSource).not.toContain('entryPreviewById[previewId]');
  });

  test('retains complete group metadata for the artwork catalog', () => {
    const declaredGroupIds = new Set(ENTRY_PREVIEW_GROUPS.map((group) => group.id));
    const visiblePreviewsByGroup = new Map(
      ENTRY_PREVIEW_GROUPS.map((group) => [
        group.id,
        VISIBLE_ENTRY_PREVIEWS.filter((preview) => preview.group === group.id),
      ]),
    );

    expect(ENTRY_PREVIEW_GROUPS.map((group) => group.id)).toEqual(['live', 'beijing', 'global']);

    for (const preview of VISIBLE_ENTRY_PREVIEWS) {
      expect(declaredGroupIds.has(preview.group)).toBe(true);
    }

    for (const group of ENTRY_PREVIEW_GROUPS) {
      expect(visiblePreviewsByGroup.get(group.id)?.length).toBeGreaterThan(0);
    }
  });

  test('includes grouped preview-only campus towns without making them playable', () => {
    const previewsById = Object.fromEntries(ENTRY_PREVIEWS.map((preview) => [preview.id, preview]));

    for (const previewId of newPreviewIds) {
      expect(previewsById[previewId]).toBeDefined();
      expect(previewsById[previewId].status).toBe('coming-soon');
      expect(VISIBLE_ENTRY_PREVIEWS.map((preview) => preview.id)).toContain(previewId);
    }

    expect(previewsById['harvard-town'].group).toBe('global');
    expect(previewsById['stanford-town'].group).toBe('global');
    expect(previewsById['mit-town'].group).toBe('global');
    expect(previewsById['oxford-town'].group).toBe('global');
    expect(previewsById['cambridge-town'].group).toBe('global');
    expect(previewsById['bnu-town'].group).toBe('beijing');
    expect(previewsById['bit-town'].group).toBe('beijing');
    expect(previewsById['bjtu-town'].group).toBe('beijing');
    expect(previewsById['uibe-town'].group).toBe('beijing');
    expect(previewsById['cufe-town'].group).toBe('beijing');

    expect(ENTRY_PREVIEW_GROUPS.map((group) => group.id)).toEqual(['live', 'beijing', 'global']);
    expect(entryFlowSource).not.toContain('onSelectPreview');
    expect(entryFlowSource).toContain('classifyVerifiedEmail(email, registry)');
    expect(entryFlowSource).not.toContain('disabled={unavailable}');
    expect(entryFlowSource).not.toContain("enterGuestCampus('harvard-town'");
    expect(entryFlowSource).not.toContain("enterGuestCampus('mit-town'");
    expect(entryFlowSource).not.toContain("enterGuestCampus('bnu-town'");
  });

  test('uses generated entry art assets for the landing preview worlds', () => {
    expect(ENTRY_PREVIEWS.map((preview) => preview.id)).toContain('ttown');
    expect(
      ENTRY_PREVIEWS.every((preview) => preview.imagePath.startsWith('/ai-town/assets/entry/')),
    ).toBe(true);
    expect(ENTRY_PREVIEWS.map((preview) => preview.imagePath)).toEqual(
      expect.arrayContaining([
        '/ai-town/assets/entry/ttown-pixel.webp',
        '/ai-town/assets/entry/thu-town-pixel.webp',
        '/ai-town/assets/entry/pku-town-pixel.webp',
      ]),
    );
  });

  test('marks new campus previews as coming soon without wiring them to playable campus ids', () => {
    expect(
      VISIBLE_ENTRY_PREVIEWS.filter((preview) => preview.status === 'coming-soon').map(
        (preview) => preview.id,
      ),
    ).toEqual([
      'pku-town',
      'bjfu-town',
      'ustb-town',
      'beihang-town',
      'cau-town',
      'blcu-town',
      'ruc-town',
      'bupt-town',
      'cugb-town',
      'harvard-town',
      'stanford-town',
      'mit-town',
      'oxford-town',
      'cambridge-town',
      'bnu-town',
      'bit-town',
      'bjtu-town',
      'uibe-town',
      'cufe-town',
    ]);
    expect(entryFlowSource).not.toContain("t('entry.statusComingSoon')");

    for (const previewId of newPreviewIds) {
      expect(entryFlowSource).not.toContain(`'${previewId.replaceAll('-', '_')}'`);
      expect(entryFlowSource).not.toContain(`"${previewId.replaceAll('-', '_')}"`);
    }
  });
});
