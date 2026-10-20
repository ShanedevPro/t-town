import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { INITIAL_SUPPORTERS } from '../../../data/initialSupporters';
import {
  SponsorAdminView,
  type AcknowledgementRecord,
} from '../../../src/components/game-shell/SponsorAdminSection';
import { SupporterThanks } from '../../../src/components/game-shell/SponsorPanel';
import '../../../src/index.css';
import i18n from '../../../src/i18n';
void i18n.changeLanguage(new URLSearchParams(location.search).get('lang') || 'zh');
function Review() {
  const [records, setRecords] = useState<AcknowledgementRecord[]>(
    INITIAL_SUPPORTERS.map((item, index) => ({
      _id: item.id,
      _creationTime: index,
      sponsorName: item.name.zh,
      sponsorNameEn: item.name.en,
      headlineZh: item.introduction.zh,
      headlineEn: item.introduction.en,
      bodyZh: item.contribution.zh,
      bodyEn: item.contribution.en,
      artworkUrl: item.logo,
      builtinLogo: item.id,
      ctaUrl: item.website,
      permanent: true,
      startsAt: 0,
      endsAt: Number.MAX_SAFE_INTEGER,
      status: 'published',
      sortOrder: index,
      createdBy: 'fixture',
      updatedBy: 'fixture',
      createdAt: 0,
      updatedAt: 0,
    })) as AcknowledgementRecord[],
  );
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
      <p>Local UI fixture · saves stay in this page</p>
      <SponsorAdminView
        records={records}
        onSave={async (form, publish) => {
          setRecords((current) => {
            const old = current.find((r) => r._id === form.campaignId);
            const next = {
              ...old,
              ...form,
              _id: form.campaignId || `fixture-${Date.now()}`,
              status: publish ? 'published' : 'draft',
              updatedAt: Date.now(),
              artworkUrl: form.file ? URL.createObjectURL(form.file) : form.artworkUrl,
            } as unknown as AcknowledgementRecord;
            return old ? current.map((r) => (r._id === old._id ? next : r)) : [...current, next];
          });
        }}
        onHide={async (id) =>
          setRecords((current) =>
            current.map((r) => (r._id === id ? { ...r, status: 'archived' } : r)),
          )
        }
        onMove={async (id, direction) =>
          setRecords((current) => {
            const next = [...current];
            const from = next.findIndex((r) => r._id === id);
            const to = from + (direction === 'up' ? -1 : 1);
            [next[from], next[to]] = [next[to], next[from]];
            return next;
          })
        }
      />
      <section style={{ marginTop: 40 }} aria-label="Published board">
        <SupporterThanks
          campaigns={records
            .filter((r) => r.status === 'published')
            .map((r) => ({
              id: r._id,
              sponsorName: r.sponsorName,
              headline: r.headlineZh,
              body: r.bodyZh,
              artworkUrl: r.artworkUrl || undefined,
              ctaUrl: r.ctaUrl,
              startsAt: 0,
              endsAt: Number.MAX_SAFE_INTEGER,
            }))}
        />
      </section>
    </main>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(<Review />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
