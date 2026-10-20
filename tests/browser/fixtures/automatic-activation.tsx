import React from 'react';
import { createRoot } from 'react-dom/client';
import { BetaWaitingScreen } from '../../../src/components/entry/BetaWaitingScreen';
import '../../../src/index.css';
import i18n from '../../../src/i18n';

// Frontend-only fixture: no authentication, database, account, mail or AI calls.
const params = new URLSearchParams(location.search);
void i18n.changeLanguage(params.get('lang') === 'zh' ? 'zh' : 'en');
createRoot(document.getElementById('root')!).render(
  <main
    style={{
      minHeight: '100vh',
      padding: '24px',
      background: '#f3efdf',
      display: 'grid',
      placeItems: 'center',
    }}
  >
    <BetaWaitingScreen
      email="review@stu.pku.edu.cn"
      schoolName="Peking University"
      invitationCodeRequired={params.get('code') === 'on'}
      activationWaitingReason={params.get('code') === 'on' ? 'invitation_code' : 'capacity_full'}
      onRedeem={() => Promise.resolve({ accepted: false })}
      onRetry={() => Promise.reject(new Error('Local availability failure'))}
    />
  </main>,
);
