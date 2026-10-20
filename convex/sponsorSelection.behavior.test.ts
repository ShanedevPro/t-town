import { selectActiveSponsorCampaigns } from './sponsors';

test('schedule boundaries exclude drafts/archived/future/expired and accept startsAt exactly now', () => {
  const now = 600_000;
  const campaigns = [
    {
      id: 'active',
      status: 'published' as const,
      startsAt: now,
      endsAt: now + 1,
      sortOrder: 0,
      createdAt: 1,
    },
    {
      id: 'future',
      status: 'published' as const,
      startsAt: now + 1,
      endsAt: now + 2,
      sortOrder: -1,
      createdAt: 1,
    },
    {
      id: 'expired',
      status: 'published' as const,
      startsAt: 0,
      endsAt: now,
      sortOrder: -1,
      createdAt: 1,
    },
    {
      id: 'draft',
      status: 'draft' as const,
      startsAt: 0,
      endsAt: now + 1,
      sortOrder: -1,
      createdAt: 1,
    },
    {
      id: 'archived',
      status: 'archived' as const,
      startsAt: 0,
      endsAt: now + 1,
      sortOrder: -1,
      createdAt: 1,
    },
  ];
  expect(selectActiveSponsorCampaigns(campaigns, now).map((c) => c.id)).toEqual(['active']);
  expect(selectActiveSponsorCampaigns(campaigns, now + 1).map((c) => c.id)).toEqual(['future']);
});
