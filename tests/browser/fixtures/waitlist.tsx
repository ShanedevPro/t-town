import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WaitlistView, type WaitlistViewModel } from '../../../src/components/entry/WaitlistPage';
import { BetaApplicationGroupCard } from '../../../src/components/entry/BetaApplicationGroup';
import '../../../src/index.css';
import i18n from '../../../src/i18n';
const params = new URLSearchParams(location.search);
void i18n.changeLanguage(params.get('lang') || 'zh');
function Fixture() {
  const [model, setModel] = useState<WaitlistViewModel>({
    email: params.has('pku') ? 'fixture@stu.pku.edu.cn' : 'fixture@example.com',
    canApply: !params.has('closed'),
    school: params.has('pku')
      ? { id: 'pku_town', nameZh: '北京大学', nameEn: 'Peking University' }
      : null,
    privacyConsentVersion: 'waitlist-2026-09-21',
    record: params.has('legacy') ? { status: 'requested' } : null,
  });
  const [done, setDone] = useState('');
  return (
    <main className="min-h-screen bg-[#dab87e] p-3">
      <div className="mx-auto max-w-[680px]">
        <WaitlistView
          model={model}
          onSubmit={async (answers) => {
            setModel((old) => ({
              ...old,
              record: {
                ...answers,
                status: 'waitlisted',
                schoolVerification: old.school ? 'recognized' : 'pending',
              },
            }));
          }}
          onWithdraw={async () =>
            setModel((old) => ({ ...old, record: { ...old.record!, status: 'withdrawn' } }))
          }
          onDelete={async () => setDone('deleted')}
          onSignOut={async () => setDone('signed out')}
          group={
            <BetaApplicationGroupCard
              context="waitlist"
              contact={{
                email: undefined,
                wechat: {
                  title: 'T-Town',
                  qrUrl: './partner-community-qr.jpg',
                  expiresAt: params.has('expired') ? 1 : Date.now() + 86400000,
                },
              }}
              downloadQr={async () => new Blob(['fixture'], { type: 'image/png' })}
            />
          }
        />
        <p data-testid="result">{done}</p>
        <button onClick={() => setModel((old) => ({ ...old, canApply: false }))}>
          Close intake fixture
        </button>
      </div>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
