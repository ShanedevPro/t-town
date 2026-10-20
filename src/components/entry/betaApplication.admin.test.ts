import { jest } from '@jest/globals';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { resources } from '../../i18n/resources';

// Render real review details with local application fixtures; no backend or mail calls.
let application: Record<string, unknown>;
jest.unstable_mockModule('convex/react', () => ({
  useQuery: () => undefined,
  useMutation: () => jest.fn(),
  usePaginatedQuery: () => ({ results: [application], status: 'Exhausted', loadMore: jest.fn() }),
}));
jest.unstable_mockModule('../../toasts', () => ({ toastOnError: jest.fn() }));
jest.unstable_mockModule('../game-shell/shared', () => ({
  Pill: ({ children }: { children: ReactNode }) => createElement('span', null, children),
  PixelButton: ({ children }: { children: ReactNode }) => createElement('button', null, children),
}));
let BetaApplicationAdminSection: typeof import('../game-shell/BetaApplicationAdminSection').BetaApplicationAdminSection;
const i18n = createInstance();
beforeAll(async () => {
  ({ BetaApplicationAdminSection } = await import('../game-shell/BetaApplicationAdminSection'));
  await i18n.init({
    resources,
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });
});

function renderApplication() {
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(BetaApplicationAdminSection, { campusIdentityArgs: {} }),
    ),
  );
}

describe.each(['en', 'zh'] as const)('application review details (%s)', (language) => {
  beforeEach(async () => {
    await i18n.changeLanguage(language);
    application = {
      _id: 'local-application',
      email: 'fixture@mails.tsinghua.edu.cn',
      status: 'submitted',
      identityVerified: true,
      createdAt: 1,
      affiliationType: 'student',
      motivation: '',
      featureInterests: ['npc_chat'],
      participationIntent: 'unsure',
      privacyConsentVersion: 'beta-2026-09-14',
    };
  });

  test('shows an unsure answer without inventing a legacy frequency or feedback promise', () => {
    const html = renderApplication();
    expect(html).toContain(`<dd>${i18n.t('entry.betaParticipationIntent.unsure')}</dd>`);
    expect(html).not.toContain(i18n.t('gameShell.admin.betaApplicationLegacyAvailability'));
    expect(html).not.toContain(i18n.t('gameShell.admin.betaApplicationLegacyFeedback'));
    expect(html).toContain(i18n.t('gameShell.admin.betaApplicationNotProvided'));
  });

  test('shows affirmative participation and escapes a WeChat ID as plain text', () => {
    application.participationIntent = 'yes';
    application.wechatId = '<a href="https://example.invalid">contact</a>';
    const html = renderApplication();
    expect(html).toContain(`<dd>${i18n.t('entry.betaParticipationIntent.yes')}</dd>`);
    expect(html).toContain('&lt;a href=&quot;https://example.invalid&quot;&gt;contact&lt;/a&gt;');
    expect(html).not.toContain('<a href="https://example.invalid">');
  });

  test('renders source and Other details as escaped plain text', () => {
    Object.assign(application, {
      featureInterests: ['other'],
      featureInterestOther: '<b>Events</b>',
      discoverySource: 'other',
      discoverySourceOther: '<i>Poster</i>',
    });
    const html = renderApplication();
    expect(html).toContain('&lt;b&gt;Events&lt;/b&gt;');
    expect(html).toContain('&lt;i&gt;Poster&lt;/i&gt;');
    expect(html).toContain(i18n.t('entry.betaDiscoverySources.other'));
  });

  test.each([true, false])(
    'keeps the legacy feedback answer %s distinct from unrecorded intent',
    (feedbackCommitment) => {
      delete application.participationIntent;
      Object.assign(application, {
        availability: 'two_three_sessions',
        feedbackCommitment,
        discoverySource: 'Campus group',
        privacyConsentVersion: 'beta-2026-08-26',
      });
      const html = renderApplication();
      expect(html).toContain(`<dd>${i18n.t('gameShell.admin.betaApplicationNotRecorded')}</dd>`);
      expect(html).toContain(i18n.t('gameShell.admin.betaApplicationLegacyAvailability'));
      expect(html).toContain(`<dd>${i18n.t('entry.betaAvailability.twoThreeSessions')}</dd>`);
      expect(html).toContain(i18n.t('gameShell.admin.betaApplicationLegacyFeedback'));
      expect(html).toContain(`<dd>${i18n.t(feedbackCommitment ? 'admin.yes' : 'admin.no')}</dd>`);
      expect(html).toContain('<dd>Campus group</dd>');
      expect(html).toContain('<dd>beta-2026-08-26</dd>');
    },
  );
});
