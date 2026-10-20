import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import { INITIAL_SUPPORTERS } from '../../../data/initialSupporters';
import { ContactAdminForm } from '../../../src/components/game-shell/BlackboardAdminSection';
import { SponsorPanel } from '../../../src/components/game-shell/SponsorPanel';
import '../../../src/index.css';
import i18n from '../../../src/i18n';
void i18n.changeLanguage(new URLSearchParams(location.search).get('lang') || 'zh');
// This is a non-scannable image placeholder for layout QA, never a public contact.
const sampleImage =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="white"/><rect x="40" y="40" width="220" height="220" fill="#eee"/><text x="150" y="150" text-anchor="middle" font-family="sans-serif" font-size="22">IMAGE PREVIEW</text><text x="150" y="320" text-anchor="middle" font-family="sans-serif" font-size="16">Local QA only</text></svg>',
  );
function Review() {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('zh') ? 'zh' : 'en';
  const [open, setOpen] = useState(new URLSearchParams(location.search).get('admin') !== '1');
  const [empty, setEmpty] = useState(false);
  const [saved, setSaved] = useState(0);
  return (
    <main
      style={{
        background: '#fff9dc',
        minHeight: '100vh',
        padding: 24,
        maxWidth: 1400,
        margin: 'auto',
      }}
    >
      <p>Local QA only · example email and image · saves stay in this page</p>
      <div style={{ display: 'flex', gap: 20, marginBottom: 24 }}>
        <button onClick={() => setOpen(true)}>Open blackboard</button>
        <button onClick={() => setEmpty(!empty)}>Toggle empty contact</button>
        <button onClick={() => void i18n.changeLanguage(locale === 'zh' ? 'en' : 'zh')}>
          ZH / EN
        </button>
      </div>
      <ContactAdminForm
        settings={null}
        onSave={async (form) => {
          setSaved(saved + 1);
          return {
            updatedAt: Date.now(),
            qrUrl: form.file ? URL.createObjectURL(form.file) : (form.qrUrl ?? null),
            qrStorageId: form.qrStorageId,
          };
        }}
      />
      <p data-testid="save-count">Local saves: {saved}</p>
      {open && (
        <SponsorPanel
          setModal={() => setOpen(false)}
          contact={
            empty
              ? null
              : {
                  email: 'support@example.com',
                  wechat: {
                    title: locale === 'zh' ? '微信交流群' : 'WeChat group',
                    qrUrl: sampleImage,
                  },
                }
          }
          state={{
            status: 'ready',
            campaigns: INITIAL_SUPPORTERS.map((item) => ({
              id: item.id,
              sponsorName: item.name[locale],
              headline: item.introduction[locale],
              body: item.contribution[locale],
              artworkUrl: item.logo,
              ctaUrl: item.website,
              startsAt: 0,
              endsAt: Number.MAX_SAFE_INTEGER,
            })),
          }}
        />
      )}
    </main>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(<Review />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
