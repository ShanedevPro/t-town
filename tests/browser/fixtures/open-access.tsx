import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EntryFlow, type GameEntryHandoff } from '../../../src/components/entry/EntryFlow';
import { WelcomeGroupPrompt } from '../../../src/components/entry/WelcomeGroupPrompt';
import { BetaApplicationGroupCard } from '../../../src/components/entry/BetaApplicationGroup';
import { buildCampusEntryState } from '../../../convex/campus/entryState';
import '../../../src/index.css';
import i18n from '../../../src/i18n';
const params = new URLSearchParams(location.search);
void i18n.changeLanguage(params.get('lang') || 'zh');
function Review() {
  const [handoff, setHandoff] = useState<GameEntryHandoff | null>(null);
  const [saved, setSaved] = useState(false);
  const required = params.get('required') === '1';
  if (handoff)
    return (
      <main className="min-h-screen bg-[#325f3e] p-8 text-white">
        <h1>{handoff.accessMode === 'full' ? 'Town ready' : 'Visitor: application required'}</h1>
        <p data-testid="profile-saved">{String(saved)}</p>
        <button
          type="button"
          onClick={() => (document.getElementById('town-action')!.textContent = 'Town usable')}
        >
          Explore town
        </button>
        <p id="town-action" />
        {handoff.showWelcomeGroup && (
          <WelcomeGroupPrompt>
            <BetaApplicationGroupCard
              context="welcome"
              contact={{
                email: undefined,
                wechat: {
                  title: 'T-Town',
                  qrUrl: './partner-community-qr.jpg',
                  expiresAt: params.has('expired') ? 1 : Date.now() + 86400000,
                },
              }}
              downloadQr={async () => new Blob(['fixture-only'], { type: 'image/png' })}
            />
          </WelcomeGroupPrompt>
        )}
      </main>
    );
  return (
    <EntryFlow
      applicationRequired={required}
      onEnterGame={setHandoff}
      onResolveEntryState={(input) =>
        buildCampusEntryState({
          tokenIdentifier: input.tokenIdentifier!,
          verifiedEmail: input.verifiedEmail!,
          profile: null,
          inviteAccess: required
            ? { allowed: false, status: 'not_invited' }
            : { allowed: true, status: 'not_required' },
        })
      }
      onSaveCampusProfile={async () => {
        setSaved(true);
      }}
    />
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(<Review />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
