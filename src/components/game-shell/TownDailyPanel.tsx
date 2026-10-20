import { townDailyVisitLoaded } from '../../../shared/goldieQuests';
import { useGoldie } from '../goldie/GoldieContext';
import { useEffect, useState } from 'react';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from './campusIdentity';
import { TownDailyPaper } from './TownDailyPaper';

export function TownDailyPanel({
  identity,
  onClose,
}: {
  identity: CampusIdentityArgs;
  onClose: () => void;
}) {
  const { i18n } = useTranslation();
  const goldie = useGoldie();
  const [editionId, setEditionId] = useState<string>();
  const language = i18n.resolvedLanguage?.startsWith('zh') ? 'zh' : 'en';
  const {
    results,
    status: listStatus,
    loadMore,
  } = usePaginatedQuery(api.townDaily.listEditions, identity, { initialNumItems: 14 });
  const response = useQuery(api.townDaily.getEdition, {
    ...identity,
    ...(editionId ? { editionId: editionId as Id<'townDailyEditions'> } : {}),
  });
  const recordRead = goldie?.quests?.read;
  useEffect(() => {
    if (townDailyVisitLoaded(response)) recordRead?.('pavilion_read');
  }, [response, recordRead]);
  return (
    <TownDailyPaper
      edition={response?.edition ?? null}
      status={response?.status ?? 'loading'}
      language={language}
      editions={results}
      onSelectEdition={setEditionId}
      canLoadMore={listStatus === 'CanLoadMore'}
      loadingMore={listStatus === 'LoadingMore'}
      onLoadMore={() => loadMore(14)}
      onClose={onClose}
    />
  );
}
