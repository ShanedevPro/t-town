import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EntryFlow } from '../../../src/components/entry/EntryFlow';
import { buildCampusEntryState } from '../../../convex/campus/entryState';
import '../../../src/index.css';
import i18n from '../../../src/i18n';
const params = new URLSearchParams(location.search);
void i18n.changeLanguage(params.get('lang') || 'zh');
function Fixture() {
  const [entered, setEntered] = useState(false);
  return entered ? (
    <p>Entered town</p>
  ) : (
    <EntryFlow
      applicationRequired={params.has('approval')}
      onEnterGame={() => setEntered(true)}
      waitlistContent={<h1>Candidate route, no game access</h1>}
      onResolveEntryState={(input) =>
        buildCampusEntryState({
          tokenIdentifier: input.tokenIdentifier!,
          verifiedEmail: input.verifiedEmail!,
          profile: null,
          waitlistScreen: true,
          inviteAccess: params.has('approval')
            ? { allowed: false, status: 'not_invited' }
            : { allowed: true, status: 'not_required' },
        })
      }
    />
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
