import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import { EmailGateScreen } from '../../../src/components/entry/EntryFlow';
import { UniversityPicker } from '../../../src/components/entry/UniversityPicker';
import { SchoolRegistryProvider } from '../../../src/components/entry/SchoolRegistryContext';
import { reviewedRegistryFixture as registry } from '../../../shared/schoolRegistry.fixture';
import {
  approvedDomainForEmail,
  INVITED_GUEST_AFFILIATION_ID,
} from '../../../shared/schoolRegistry';
import type { RegistrationUniversityId } from '../../../shared/registrationUniversities';
import '../../../src/index.css';
import i18n from '../../../src/i18n';

// Component fixture only: no accounts, Clerk calls, backend, or email delivery.
const params = new URLSearchParams(location.search);
void i18n.changeLanguage(params.get('lang') || 'zh');

function Fixture() {
  const { t } = useTranslation();
  const [university, setUniversity] = useState<RegistrationUniversityId | ''>('');
  const [error, setError] = useState('');
  const [accepted, setAccepted] = useState('');
  return (
    <SchoolRegistryProvider registry={registry}>
      <main className="mx-auto max-w-3xl p-3">
        {params.has('plain') ? (
          <UniversityPicker value={university} onChange={setUniversity} />
        ) : (
          <EmailGateScreen
            university={university}
            onUniversityChange={setUniversity}
            error={error}
            onBack={() => {}}
            onClearError={() => setError('')}
            onRejected={() => setError(t('entry.emailGateRejected'))}
            onAccepted={(email, invited) =>
              setAccepted(JSON.stringify({ email, invited, university }))
            }
            onCheckEligibility={async (email) => {
              if (params.has('delay')) await new Promise((resolve) => setTimeout(resolve, 500));
              if (email === 'guest@example.test')
                return { eligible: true, homeUniversityId: INVITED_GUEST_AFFILIATION_ID };
              const mapping = approvedDomainForEmail(email, registry);
              return { eligible: Boolean(mapping), homeUniversityId: mapping?.schoolId ?? null };
            }}
          />
        )}
        <output data-testid="registration-accepted" className="block break-all">
          {accepted}
        </output>
      </main>
    </SchoolRegistryProvider>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
